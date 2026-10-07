import pg from 'pg';
import { readFile } from 'node:fs/promises';
const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 5000,
  statement_timeout: 10000,
});
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
try {
  await client.connect();
  await client.query('BEGIN');
  await client.query(
    await readFile(
      new URL('../migrations/001-inbox.sql', import.meta.url),
      'utf8',
    ),
  );
  const password = process.env.NOTIFICATION_RUNTIME_PASSWORD;
  if (
    !password ||
    !/^[A-Za-z0-9_-]{24,}$/.test(password) ||
    password.startsWith('replace-')
  )
    throw new Error('Invalid runtime password');
  const existing = await client.query(
    "SELECT rolsuper,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname='notification_app'",
  );
  if (
    existing.rows.some(
      (row) => row.rolsuper || row.rolcreatedb || row.rolcreaterole,
    )
  )
    throw new Error('Refusing privileged role');
  const role = await client.query(
    "SELECT format('%s ROLE notification_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD %L', $1::text,$2::text) AS sql",
    [existing.rowCount ? 'ALTER' : 'CREATE', password],
  );
  await client.query(role.rows[0].sql);
  await client.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
  await client.query(
    'GRANT USAGE ON SCHEMA public TO notification_app; GRANT SELECT,INSERT,UPDATE ON notification_inbox TO notification_app; GRANT SELECT,INSERT ON notification_receipts TO notification_app',
  );
  await client.query('COMMIT');
  console.log('Notification schema ready');
} catch {
  throw new Error('Notification migration failed; raw credentials withheld');
} finally {
  await client.end();
}
