import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import pg from 'pg';
import { Store } from '../src/store.mjs';
import { publishNext, deliverNext } from '../src/workers.mjs';
import { parseEvent } from '../src/event.mjs';
import { Broker } from '../src/broker.mjs';
import { setTimeout as delay } from 'node:timers/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const url = process.env.TEST_DATABASE_URL;
const enabled = Boolean(url);
let pool;
before(async () => {
  if (!enabled) return;
  if (!/^medislot(?:_[a-z0-9]+)*_test$/.test(new URL(url).pathname.slice(1)))
    throw new Error('Dedicated test DB required');
  const databaseUrl = new URL(url);
  const name = `medislot_notifications_${randomUUID().replaceAll('-', '')}_test`;
  const ownerUrl = new URL(url);
  ownerUrl.pathname = '/postgres';
  const owner = new pg.Client({ connectionString: ownerUrl.toString() });
  await owner.connect();
  try {
    await owner.query(`CREATE DATABASE "${name}"`);
  } finally {
    await owner.end();
  }
  databaseUrl.pathname = `/${name}`;
  pool = new pg.Pool({ connectionString: databaseUrl.toString(), max: 5 });
  const migrations = new URL('../../../prisma/migrations/', import.meta.url);
  for (const entry of (await readdir(migrations, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name)))
    await pool.query(
      await readFile(
        new URL(`${entry.name}/migration.sql`, migrations),
        'utf8',
      ),
    );
  await pool.query(
    await readFile(
      new URL('../migrations/001-inbox.sql', import.meta.url),
      'utf8',
    ),
  );
  for (let pass = 0; pass < 2; pass++) {
    const migrated = spawnSync(
      process.execPath,
      [fileURLToPath(new URL('../src/migrate.mjs', import.meta.url))],
      {
        env: {
          ...process.env,
          DATABASE_URL: databaseUrl.toString(),
          NOTIFICATION_RUNTIME_PASSWORD:
            'synthetic-notification-runtime-password-for-tests',
        },
        encoding: 'utf8',
      },
    );
    if (migrated.status !== 0)
      throw new Error(
        'Notification migration/provision failed; raw output withheld',
      );
  }
  console.log(`Retained isolated synthetic notification database: ${name}`);
});
after(async () => {
  await pool?.end();
});
const sample = () => ({
  eventId: randomUUID(),
  eventType: 'appointment.created',
  appointmentId: randomUUID(),
  occurredAt: new Date().toISOString(),
  schemaVersion: 1,
  payload: {
    status: 'CONFIRMED',
    startTime: '2035-01-01T10:00:00Z',
    endTime: '2035-01-01T10:30:00Z',
  },
});

test(
  'real DB: notification migration repeats safely and runtime can deliver without DDL or clinical access',
  { skip: !enabled },
  async () => {
    const runtimeUrl = new URL(pool.options.connectionString);
    runtimeUrl.username = 'notification_app';
    runtimeUrl.password = 'synthetic-notification-runtime-password-for-tests';
    const runtime = new pg.Pool({ connectionString: runtimeUrl.toString() });
    try {
      const store = new Store(runtime),
        event = sample();
      await store.receive(event);
      await store.demoDeliver(await store.claim('notification_inbox'));
      assert.equal(
        (
          await runtime.query(
            'SELECT 1 FROM notification_receipts WHERE event_id=$1',
            [event.eventId],
          )
        ).rowCount,
        1,
      );
      for (const sql of [
        'SELECT * FROM users',
        'SELECT * FROM notification_outbox',
        'CREATE TABLE public.should_not_create(id integer)',
        'DELETE FROM notification_receipts WHERE false',
      ])
        await assert.rejects(
          runtime.query(sql),
          (error) => error.code === '42501',
        );
    } finally {
      await runtime.end();
    }
  },
);

test(
  'real DB: inbox duplicate is idempotent, collision refused and provider failure recovers after restart',
  { skip: !enabled },
  async () => {
    const event = sample();
    const store = new Store(pool);
    await store.receive(event);
    await store.receive(event);
    await assert.rejects(
      store.receive({ ...event, eventType: 'appointment.cancelled' }),
      /COLLISION/,
    );
    await deliverNext(store, {
      deliver: async () => {
        throw new Error('synthetic outage');
      },
    });
    assert.equal(
      (
        await pool.query(
          'SELECT status,last_error FROM notification_inbox WHERE event_id=$1',
          [event.eventId],
        )
      ).rows[0].status,
      'PENDING',
    );
    assert.equal(await store.claim('notification_inbox'), undefined);
    await pool.query(
      'UPDATE notification_inbox SET available_at=now() WHERE event_id=$1',
      [event.eventId],
    );
    const row = await store.claim('notification_inbox');
    await new Store(pool).demoDeliver(row);
    await new Store(pool).demoDeliver(row);
    assert.equal(
      (
        await pool.query(
          'SELECT count(*)::int AS count FROM notification_receipts WHERE event_id=$1',
          [event.eventId],
        )
      ).rows[0].count,
      1,
    );
    assert.equal(
      (
        await pool.query(
          'SELECT status FROM notification_inbox WHERE event_id=$1',
          [event.eventId],
        )
      ).rows[0].status,
      'DELIVERED',
    );
  },
);
test(
  'real DB: expired leases recover, stale owner cannot acknowledge and exhausted rows reach DLQ',
  { skip: !enabled },
  async () => {
    const event = sample();
    const store = new Store(pool);
    await store.receive(event);
    const staleToken = randomUUID();
    await pool.query(
      "UPDATE notification_inbox SET attempts=2,lease_token=$2,available_at=now()-interval '1 minute' WHERE event_id=$1",
      [event.eventId, staleToken],
    );
    const claims = await Promise.all([
      store.claim('notification_inbox'),
      new Store(pool).claim('notification_inbox'),
    ]);
    assert.equal(claims.filter(Boolean).length, 1);
    const row = claims.find(Boolean);
    assert.equal(row.attempts, 3);
    await store.finish(
      'notification_inbox',
      { ...row, lease_token: staleToken },
      'DELIVERED',
    );
    assert.equal(
      (
        await pool.query(
          'SELECT status FROM notification_inbox WHERE event_id=$1',
          [event.eventId],
        )
      ).rows[0].status,
      'PENDING',
    );
    await store.fail(
      'notification_inbox',
      { ...row, attempts: 5 },
      'PROVIDER_UNAVAILABLE',
    );
    const exhausted = sample();
    await store.receive(exhausted);
    await pool.query(
      "UPDATE notification_inbox SET attempts=5,lease_token=$2,available_at=now()-interval '1 minute' WHERE event_id=$1",
      [exhausted.eventId, randomUUID()],
    );
    assert.equal(await store.claim('notification_inbox'), undefined);
    assert.equal(
      (
        await pool.query(
          'SELECT status FROM notification_inbox WHERE event_id=$1',
          [exhausted.eventId],
        )
      ).rows[0].status,
      'DEAD',
    );
    const publications = [];
    await store.deadLetters({
      publish: async (event, dead) => publications.push([event.eventId, dead]),
    });
    assert.ok(publications.some(([id, dead]) => id === event.eventId && dead));
    assert.ok(
      (
        await pool.query(
          'SELECT dead_lettered_at FROM notification_inbox WHERE event_id=$1',
          [event.eventId],
        )
      ).rows[0].dead_lettered_at,
    );
  },
);
test(
  'real DB: audit/outbox commit, rollback, restart and broker outage preserve appointment',
  { skip: !enabled },
  async () => {
    const client = await pool.connect();
    let appointmentId, eventId;
    try {
      await client.query('BEGIN');
      const insert = async (sql, values) =>
        (await client.query(sql, values)).rows[0].id;
      const doctorUser = await insert(
        "INSERT INTO users(email,password_hash,role) VALUES($1,'synthetic','DOCTOR') RETURNING id",
        [`${randomUUID()}@example.invalid`],
      );
      const patientUser = await insert(
        "INSERT INTO users(email,password_hash,role) VALUES($1,'synthetic','PATIENT') RETURNING id",
        [`${randomUUID()}@example.invalid`],
      );
      const speciality = await insert(
        'INSERT INTO specialities(name) VALUES($1) RETURNING id',
        [randomUUID()],
      );
      const doctor = await insert(
        "INSERT INTO doctors(user_id,full_name,speciality_id,license_number) VALUES($1,'Synthetic',$2,$3) RETURNING id",
        [doctorUser, speciality, randomUUID()],
      );
      const patient = await insert(
        "INSERT INTO patients(user_id,full_name) VALUES($1,'Synthetic') RETURNING id",
        [patientUser],
      );
      const schedule = await insert(
        "INSERT INTO schedules(doctor_id,start_time,end_time,status) VALUES($1,'2035-01-01T10:00:00Z','2035-01-01T10:30:00Z','BOOKED') RETURNING id",
        [doctor],
      );
      appointmentId = await insert(
        "INSERT INTO appointments(patient_id,schedule_id,reason) VALUES($1,$2,'private medical reason') RETURNING id",
        [patient, schedule],
      );
      await client.query('SAVEPOINT rolled_back_audit');
      const rolledBack = await insert(
        "INSERT INTO appointment_audits(appointment_id,actor_user_id,action,new_status,new_schedule_id) VALUES($1,$2,'CREATED','CONFIRMED',$3) RETURNING id",
        [appointmentId, patientUser, schedule],
      );
      assert.equal(
        (
          await client.query(
            'SELECT 1 FROM notification_outbox WHERE event_id=$1',
            [rolledBack],
          )
        ).rowCount,
        1,
      );
      await client.query('ROLLBACK TO SAVEPOINT rolled_back_audit');
      assert.equal(
        (
          await client.query(
            'SELECT 1 FROM notification_outbox WHERE event_id=$1',
            [rolledBack],
          )
        ).rowCount,
        0,
      );
      eventId = await insert(
        "INSERT INTO appointment_audits(appointment_id,actor_user_id,action,new_status,new_schedule_id) VALUES($1,$2,'CREATED','CONFIRMED',$3) RETURNING id",
        [appointmentId, patientUser, schedule],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    const row = (
      await pool.query('SELECT * FROM notification_outbox WHERE event_id=$1', [
        eventId,
      ])
    ).rows[0];
    const event = parseEvent(Buffer.from(JSON.stringify(row.payload)));
    assert.equal(event.appointmentId, appointmentId);
    assert.ok(!JSON.stringify(event).includes('private'));
    const store = new Store(pool);
    await publishNext(store, {
      publish: async () => {
        throw new Error('synthetic outage');
      },
    });
    assert.equal(
      (
        await pool.query('SELECT status FROM appointments WHERE id=$1', [
          appointmentId,
        ])
      ).rows[0].status,
      'CONFIRMED',
    );
    assert.equal(
      (
        await pool.query(
          'SELECT status FROM notification_outbox WHERE event_id=$1',
          [eventId],
        )
      ).rows[0].status,
      'PENDING',
    );
    await pool.query(
      'UPDATE notification_outbox SET available_at=now() WHERE event_id=$1',
      [eventId],
    );
    await publishNext(new Store(pool), { publish: async () => {} });
    const published = (
      await pool.query(
        'SELECT status,published_at FROM notification_outbox WHERE event_id=$1',
        [eventId],
      )
    ).rows[0];
    assert.equal(published.status, 'PUBLISHED');
    assert.ok(published.published_at);
  },
);

test(
  'real RabbitMQ + PG: requeue after inbox failure, reconnect, duplicate event and confirmed DLQ',
  { skip: !enabled || !process.env.TEST_RABBITMQ_URL },
  async () => {
    const queue = `medislot.test.${randomUUID()}`;
    const broker = new Broker({
      rabbitUrl: process.env.TEST_RABBITMQ_URL,
      queue,
      deadQueue: `${queue}.dead`,
    });
    const store = new Store(pool);
    const event = sample();
    const eventually = async (check) => {
      const until = Date.now() + 10000;
      while (Date.now() < until) {
        if (await check()) return;
        await delay(50);
      }
      throw new Error('Timed out waiting for notification state');
    };
    try {
      await broker.connect();
      await broker.publish(event);
      await broker.consume({
        receive: async () => {
          throw new Error('synthetic inbox outage');
        },
      });
      await eventually(() => !broker.channel);
      await broker.close();
      await broker.connect();
      let received = 0;
      await broker.consume({
        receive: async (event) => {
          await store.receive(event);
          received++;
        },
      });
      await eventually(
        async () =>
          (
            await pool.query(
              'SELECT 1 FROM notification_inbox WHERE event_id=$1',
              [event.eventId],
            )
          ).rowCount === 1,
      );
      await broker.publish(event);
      await broker.publish(event);
      await eventually(() => received === 3);
      await deliverNext(store, { deliver: (row) => store.demoDeliver(row) });
      assert.equal(
        (
          await pool.query(
            'SELECT count(*)::int AS count FROM notification_receipts WHERE event_id=$1',
            [event.eventId],
          )
        ).rows[0].count,
        1,
      );
      await broker.publish(event, true);
      const dead = await broker.channel.get(`${queue}.dead`, { noAck: true });
      assert.equal(JSON.parse(dead.content).eventId, event.eventId);
    } finally {
      if (broker.channel && broker.consumerTag)
        await broker.channel.cancel(broker.consumerTag);
      await broker.channel?.deleteQueue(queue);
      await broker.channel?.deleteQueue(`${queue}.dead`);
      await broker.close();
    }
  },
);
