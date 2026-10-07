import { randomUUID } from 'node:crypto';

export class Store {
  constructor(pool, maxAttempts = 5, leaseMs = 30000) {
    this.pool = pool;
    this.maxAttempts = maxAttempts;
    this.leaseMs = leaseMs;
  }
  async claim(table) {
    if (!['notification_outbox', 'notification_inbox'].includes(table))
      throw new Error('Invalid worker table');
    // Expired leases recover after a crash; exhausted attempts become inspectable DEAD rows.
    await this.pool.query(
      `UPDATE ${table} SET status='DEAD',lease_token=NULL,last_error='ATTEMPTS_EXHAUSTED' WHERE status='PENDING' AND attempts >= $1 AND available_at <= now()`,
      [this.maxAttempts],
    );
    const token = randomUUID();
    const result = await this.pool.query(
      `
      WITH candidate AS (SELECT event_id FROM ${table} WHERE status='PENDING' AND attempts < $1 AND available_at <= now()
        ORDER BY created_at,event_id FOR UPDATE SKIP LOCKED LIMIT 1)
      UPDATE ${table} t SET attempts=attempts+1,lease_token=$2,available_at=now()+$3 * interval '1 millisecond'
      FROM candidate c WHERE t.event_id=c.event_id RETURNING t.*`,
      [this.maxAttempts, token, this.leaseMs],
    );
    return result.rows[0];
  }
  async finish(table, row, status) {
    if (!['notification_outbox', 'notification_inbox'].includes(table))
      throw new Error('Invalid worker table');
    const timestamp =
      table === 'notification_outbox' ? ',published_at=now()' : '';
    await this.pool.query(
      `UPDATE ${table} SET status=$3,lease_token=NULL,last_error=NULL${timestamp} WHERE event_id=$1 AND lease_token=$2`,
      [row.event_id, row.lease_token, status],
    );
  }
  async fail(table, row, code) {
    if (!['notification_outbox', 'notification_inbox'].includes(table))
      throw new Error('Invalid worker table');
    const status = row.attempts >= this.maxAttempts ? 'DEAD' : 'PENDING';
    const delay = Math.min(60000, 1000 * 2 ** (row.attempts - 1));
    await this.pool.query(
      `UPDATE ${table} SET status=$3,lease_token=NULL,last_error=$4,available_at=now()+$5 * interval '1 millisecond' WHERE event_id=$1 AND lease_token=$2`,
      [row.event_id, row.lease_token, status, code, delay],
    );
  }
  async receive(event) {
    const result = await this.pool.query(
      `INSERT INTO notification_inbox(event_id,payload) VALUES($1,$2) ON CONFLICT(event_id) DO NOTHING`,
      [event.eventId, event],
    );
    if (!result.rowCount) {
      const existing = await this.pool.query(
        'SELECT payload=$2::jsonb AS matches FROM notification_inbox WHERE event_id=$1',
        [event.eventId, event],
      );
      if (!existing.rows[0]?.matches) throw new Error('EVENT_ID_COLLISION');
    }
  }
  async demoDeliver(row) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const owned = await client.query(
        "SELECT event_id FROM notification_inbox WHERE event_id=$1 AND lease_token=$2 AND status='PENDING' FOR UPDATE",
        [row.event_id, row.lease_token],
      );
      if (owned.rowCount) {
        // No address, reason, or external send: demo receipt and delivery commit atomically.
        await client.query(
          'INSERT INTO notification_receipts(event_id) VALUES($1) ON CONFLICT DO NOTHING',
          [row.event_id],
        );
        await client.query(
          "UPDATE notification_inbox SET status='DELIVERED',lease_token=NULL,last_error=NULL WHERE event_id=$1",
          [row.event_id],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  async deadLetters(broker, table = 'notification_inbox') {
    if (!['notification_outbox', 'notification_inbox'].includes(table))
      throw new Error('Invalid worker table');
    // Repeat publication after a crash is possible; eventId stays stable for diagnostics.
    const rows = await this.pool.query(
      `SELECT event_id,payload FROM ${table} WHERE status='DEAD' AND dead_lettered_at IS NULL ORDER BY created_at LIMIT 20`,
    );
    for (const row of rows.rows) {
      await broker.publish(row.payload, true);
      await this.pool.query(
        `UPDATE ${table} SET dead_lettered_at=now() WHERE event_id=$1`,
        [row.event_id],
      );
    }
  }
}
