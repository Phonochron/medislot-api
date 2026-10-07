import 'dotenv/config';
import pg from 'pg';

const role = process.env.DB_RUNTIME_ROLE ?? 'medislot_app';
const password = process.env.DB_RUNTIME_PASSWORD;
if (!/^[a-z][a-z0-9_]{0,62}$/.test(role))
  throw new Error('Invalid runtime role identifier');
if (
  !password ||
  !/^[A-Za-z0-9_-]{24,}$/.test(password) ||
  password.startsWith('replace-')
)
  throw new Error(
    'DB_RUNTIME_PASSWORD must be non-placeholder and URL-safe with at least 24 characters',
  );
const client = new pg.Client({
  connectionString:
    process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL,
});
await client.connect();
try {
  await client.query('BEGIN');
  const existing = await client.query(
    'SELECT rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = $1',
    [role],
  );
  if (
    existing.rows.some(
      (row) => row.rolsuper || row.rolcreatedb || row.rolcreaterole,
    )
  )
    throw new Error('Refusing to repurpose an existing privileged role');
  // Utility statements require identifiers/literals, escaped server-side by format.
  const statement = await client.query(
    "SELECT format('%s ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD %L', $1::text, $2::text, $3::text) AS sql",
    [existing.rowCount ? 'ALTER' : 'CREATE', role, password],
  );
  await client.query(statement.rows[0].sql);
  const database = await client.query('SELECT current_database() AS name');
  const grants = await client.query(
    "SELECT format('GRANT CONNECT ON DATABASE %I TO %I; GRANT USAGE ON SCHEMA public TO %I; GRANT SELECT, INSERT, UPDATE, DELETE ON users, doctors, patients, specialities, schedules TO %I; GRANT SELECT, INSERT, UPDATE ON appointments TO %I; GRANT SELECT, INSERT ON appointment_audits TO %I;', $1::text, $2::text, $2::text, $2::text, $2::text, $2::text) AS sql",
    [database.rows[0].name, role],
  );
  await client.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
  await client.query(grants.rows[0].sql);
  const outboxGrant = await client.query(
    "SELECT format('GRANT SELECT, INSERT ON notification_outbox TO %I', $1::text) AS sql",
    [role],
  );
  await client.query(outboxGrant.rows[0].sql);
  const publisherRole = process.env.DB_PUBLISHER_ROLE ?? `${role}_publisher`;
  const publisherPassword = process.env.DB_PUBLISHER_PASSWORD ?? password;
  if (
    !/^[a-z][a-z0-9_]{0,62}$/.test(publisherRole) ||
    publisherRole === role ||
    !/^[A-Za-z0-9_-]{24,}$/.test(publisherPassword) ||
    publisherPassword.startsWith('replace-')
  )
    throw new Error('Invalid publisher role/password');
  const publisher = await client.query(
    'SELECT rolsuper,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname=$1',
    [publisherRole],
  );
  if (
    publisher.rows.some(
      (row) => row.rolsuper || row.rolcreatedb || row.rolcreaterole,
    )
  )
    throw new Error('Refusing privileged publisher role');
  const publisherStatement = await client.query(
    "SELECT format('%s ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD %L', $1::text,$2::text,$3::text) AS sql",
    [publisher.rowCount ? 'ALTER' : 'CREATE', publisherRole, publisherPassword],
  );
  await client.query(publisherStatement.rows[0].sql);
  const publisherGrants = await client.query(
    "SELECT format('GRANT CONNECT ON DATABASE %I TO %I; GRANT USAGE ON SCHEMA public TO %I; GRANT SELECT, UPDATE ON notification_outbox TO %I;', $1::text,$2::text,$2::text,$2::text) AS sql",
    [database.rows[0].name, publisherRole],
  );
  await client.query(publisherGrants.rows[0].sql);
  await client.query('COMMIT');
  console.log('Runtime role provisioned with table-specific privileges.');
} catch {
  await client.query('ROLLBACK');
  throw new Error(
    'Runtime role provisioning failed; verify migration account privileges.',
  );
} finally {
  await client.end();
}
