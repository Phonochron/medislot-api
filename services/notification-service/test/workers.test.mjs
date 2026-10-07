import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { parseEvent } from '../src/event.mjs';
import { configuration } from '../src/config.mjs';
import { publishNext, deliverNext } from '../src/workers.mjs';
import { Broker } from '../src/broker.mjs';
import { Store } from '../src/store.mjs';

export const event = () => ({
  eventId: randomUUID(),
  eventType: 'appointment.created',
  appointmentId: randomUUID(),
  schemaVersion: 1,
  occurredAt: new Date().toISOString(),
  payload: {
    status: 'CONFIRMED',
    startTime: '2035-01-01T10:00:00Z',
    endTime: '2035-01-01T10:30:00Z',
  },
});

test('strict event contract rejects medical data, wrong version, oversized messages and invalid times', () => {
  const valid = event();
  assert.deepEqual(parseEvent(Buffer.from(JSON.stringify(valid))), valid);
  for (const invalid of [
    { ...valid, reason: 'private' },
    { ...valid, schemaVersion: 2 },
    { ...valid, payload: { ...valid.payload, reason: 'private' } },
    {
      ...valid,
      payload: { ...valid.payload, endTime: '2030-01-01T00:00:00Z' },
    },
    { ...valid, eventType: 'arbitrary.created' },
  ])
    assert.throws(() => parseEvent(Buffer.from(JSON.stringify(invalid))));
  assert.throws(() => parseEvent(Buffer.alloc(8193)));
});
test('configuration validates urls and refuses unimplemented real providers', () => {
  const env = {
    DATABASE_URL: 'postgres://demo@localhost/demo',
    RABBITMQ_URL: 'amqp://localhost',
  };
  assert.equal(configuration(env).maxAttempts, 5);
  assert.throws(() =>
    configuration({ ...env, NOTIFICATION_PROVIDER: 'email' }),
  );
  assert.throws(() =>
    configuration({ ...env, RABBITMQ_URL: 'http://localhost' }),
  );
  assert.throws(() =>
    configuration({ ...env, NOTIFICATION_NAMESPACE: 'bad space' }),
  );
});
test('publisher only marks an event after confirmation; outage schedules retry with sanitized error', async () => {
  const row = {
    event_id: randomUUID(),
    lease_token: randomUUID(),
    payload: event(),
  };
  const calls = [];
  const store = {
    claim: async () => row,
    finish: async (...args) => calls.push(['finish', ...args]),
    fail: async (...args) => calls.push(['fail', ...args]),
  };
  await publishNext(store, { publish: async () => calls.push(['confirmed']) });
  assert.equal(calls[0][0], 'confirmed');
  assert.equal(calls[1][0], 'finish');
  calls.length = 0;
  await publishNext(store, {
    publish: async () => {
      throw new Error('secret broker URL');
    },
  });
  assert.equal(calls[0][0], 'fail');
  assert.equal(calls[0][3], 'BROKER_UNAVAILABLE');
  assert.equal(
    await publishNext({ ...store, claim: async () => undefined }, {}),
    false,
  );
});
test('provider failure never touches core appointment and uses independent retry', async () => {
  const calls = [];
  await deliverNext(
    { claim: async () => ({}), fail: async (...args) => calls.push(args) },
    {
      deliver: async () => {
        throw new Error('provider failed');
      },
    },
  );
  assert.equal(calls[0][0], 'notification_inbox');
  assert.equal(calls[0][2], 'PROVIDER_UNAVAILABLE');
});
test('consumer acknowledges only after durable inbox and closes channel on DB failure for requeue', async () => {
  const calls = [];
  const channel = {
    ack: () => calls.push('ack'),
    close: async () => calls.push('close'),
  };
  const message = { content: Buffer.from(JSON.stringify(event())) };
  const broker = new Broker({});
  await broker.accept(channel, message, {
    receive: async () => calls.push('insert'),
  });
  assert.deepEqual(calls, ['insert', 'ack']);
  calls.length = 0;
  await broker.accept(channel, message, {
    receive: async () => {
      throw new Error('DB outage');
    },
  });
  assert.deepEqual(calls, ['close']);
});
test('malformed messages and event ID collisions are sanitized and confirmed to DLQ before ack', async () => {
  const calls = [];
  const channel = {
    ack: () => calls.push('ack'),
    close: async () => calls.push('close'),
  };
  const broker = new Broker({});
  broker.publish = async (value, dead) => calls.push([value, dead]);
  await broker.accept(
    channel,
    { content: Buffer.from('{"reason":"private"}') },
    {},
  );
  assert.deepEqual(calls[0], [
    { eventId: 'invalid', errorCode: 'INVALID_EVENT' },
    true,
  ]);
  assert.equal(calls[1], 'ack');
  calls.length = 0;
  await broker.accept(
    channel,
    { content: Buffer.from(JSON.stringify(event())) },
    {
      receive: async () => {
        throw new Error('EVENT_ID_COLLISION');
      },
    },
  );
  assert.equal(calls[0][0].errorCode, 'EVENT_ID_COLLISION');
  assert.equal(calls[1], 'ack');
});
test('mandatory returned messages fail even when publisher confirm succeeds', async () => {
  const channel = new EventEmitter();
  channel.close = async () => {};
  channel.sendToQueue = (_queue, content, options, callback) => {
    assert.equal(options.persistent, true);
    assert.equal(options.mandatory, true);
    channel.emit('return', {
      properties: { correlationId: options.correlationId },
    });
    callback(null);
  };
  const broker = new Broker({ queue: 'main', deadQueue: 'dead' });
  broker.channel = channel;
  await assert.rejects(broker.publish(event()), /UNROUTABLE/);
  assert.equal(channel.listenerCount('return'), 0);
});
test('retry delay is bounded, fifth failure becomes DEAD and arbitrary SQL identifiers are refused', async () => {
  const calls = [];
  const store = new Store({
    query: async (...args) => {
      calls.push(args);
      return { rows: [] };
    },
  });
  await store.fail(
    'notification_inbox',
    { event_id: randomUUID(), lease_token: randomUUID(), attempts: 1 },
    'PROVIDER_UNAVAILABLE',
  );
  assert.equal(calls[0][1][2], 'PENDING');
  assert.equal(calls[0][1][4], 1000);
  await store.fail(
    'notification_inbox',
    { event_id: randomUUID(), lease_token: randomUUID(), attempts: 5 },
    'PROVIDER_UNAVAILABLE',
  );
  assert.equal(calls[1][1][2], 'DEAD');
  await assert.rejects(store.claim('arbitrary'));
});
