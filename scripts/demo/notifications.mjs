import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { setTimeout as delay } from 'node:timers/promises';

export async function inspectNotifications(fixture, appointmentId, rabbitUrl) {
  const rows = (
    await fixture.client.query(
      "SELECT payload,status FROM notification_outbox WHERE payload->>'appointmentId'=$1 ORDER BY created_at,event_id",
      [appointmentId],
    )
  ).rows;
  assert.deepEqual(
    rows.map((row) => row.payload.eventType),
    ['appointment.created', 'appointment.rescheduled', 'appointment.cancelled'],
  );
  assert.ok(!JSON.stringify(rows).match(/reason|email|password|patientId/));
  assert.ok(rows.every((row) => row.status === 'PENDING'));
  if (!rabbitUrl)
    return {
      transport: 'not started',
      outboxEvents: rows.length,
      outboxStatus: 'PENDING',
      demoReceipts: 0,
    };
  const { Broker } = await import(
    '../../services/notification-service/src/broker.mjs'
  );
  const { Store } = await import(
    '../../services/notification-service/src/store.mjs'
  );
  const { publishNext, deliverNext } = await import(
    '../../services/notification-service/src/workers.mjs'
  );
  await fixture.client.query(
    await readFile(
      new URL(
        '../../services/notification-service/migrations/001-inbox.sql',
        import.meta.url,
      ),
      'utf8',
    ),
  );
  // This optional in-process demonstration uses its isolated fixture owner for
  // inspection/inbox setup. Deployed workers use separate limited roles/databases.
  const pool = new pg.Pool({
    connectionString: fixture.ownerUrl,
    max: 3,
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
  });
  const store = new Store(pool);
  const queue = `medislot.demo.${fixture.name}`;
  const broker = new Broker({ rabbitUrl, queue, deadQueue: `${queue}.dead` });
  try {
    await broker.connect();
    await broker.consume(store);
    for (let i = 0; i < rows.length; i++)
      assert.equal(await publishNext(store, broker), true);
    const until = Date.now() + 10000;
    let count = 0;
    while (Date.now() < until) {
      count = (
        await pool.query(
          'SELECT count(*)::int AS count FROM notification_inbox',
        )
      ).rows[0].count;
      if (count === rows.length) break;
      await delay(50);
    }
    assert.equal(count, rows.length);
    for (let i = 0; i < rows.length; i++)
      assert.equal(
        await deliverNext(store, { deliver: (row) => store.demoDeliver(row) }),
        true,
      );
    const receipts = (
      await pool.query(
        'SELECT count(*)::int AS count FROM notification_receipts',
      )
    ).rows[0].count;
    assert.equal(receipts, rows.length);
    const published = (
      await pool.query(
        "SELECT count(*)::int AS count FROM notification_outbox WHERE status='PUBLISHED' AND published_at IS NOT NULL",
      )
    ).rows[0].count;
    assert.equal(published, rows.length);
    return {
      transport: 'RabbitMQ',
      outboxEvents: rows.length,
      outboxStatus: 'PUBLISHED',
      demoReceipts: receipts,
      externalMessagesSent: 0,
    };
  } finally {
    if (broker.channel && broker.consumerTag)
      await broker.channel.cancel(broker.consumerTag);
    await broker.close();
    await pool.end();
  }
}
