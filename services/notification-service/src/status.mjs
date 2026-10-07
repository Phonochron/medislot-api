import pg from 'pg';
const table =
  process.argv[2] === 'publisher'
    ? 'notification_outbox'
    : 'notification_inbox';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 5000,
  statement_timeout: 10000,
});
try {
  const result = await pool.query(
    `SELECT status,count(*)::int AS count,min(created_at) AS oldest_created_at,max(attempts) AS maximum_attempts,count(*) FILTER(WHERE lease_token IS NOT NULL)::int AS leased,count(*) FILTER(WHERE status='DEAD' AND dead_lettered_at IS NULL)::int AS awaiting_dlq FROM ${table} GROUP BY status ORDER BY status`,
  );
  console.log(JSON.stringify({ component: table, statuses: result.rows }));
} catch {
  console.error('Notification status unavailable; credentials withheld');
  process.exitCode = 1;
} finally {
  await pool.end();
}
