import { randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import pg from 'pg';

export async function prepareDemo(source) {
  const suffix = randomUUID().replaceAll('-', '');
  const name = `medislot_demo_${suffix}_test`;
  const adminUrl = new URL(source);
  adminUrl.pathname = '/postgres';
  const admin = new pg.Client({
    connectionString: adminUrl.toString(),
    connectionTimeoutMillis: 5000,
  });
  try {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
  } finally {
    await admin.end();
  }
  const owner = new URL(source);
  owner.pathname = `/${name}`;
  const role = `medislot_demo_${suffix}`;
  const runtimePassword = randomBytes(24).toString('hex');
  const accounts = Object.fromEntries(
    ['admin', 'doctor', 'patient', 'otherPatient'].map((key) => [
      key,
      {
        email: `${key.toLowerCase()}-${suffix}@example.invalid`,
        password: randomBytes(24).toString('hex'),
      },
    ]),
  );
  const runtime = new URL(owner);
  runtime.username = role;
  runtime.password = runtimePassword;
  const childEnv = {
    ...process.env,
    NODE_ENV: 'test',
    DATABASE_URL: runtime.toString(),
    MIGRATION_DATABASE_URL: owner.toString(),
    DB_RUNTIME_ROLE: role,
    DB_RUNTIME_PASSWORD: runtimePassword,
    DB_PUBLISHER_ROLE: `${role}_publisher`,
    DB_PUBLISHER_PASSWORD: runtimePassword,
    BOOTSTRAP_ADMIN_EMAIL: accounts.admin.email,
    BOOTSTRAP_ADMIN_PASSWORD: accounts.admin.password,
  };
  for (const script of [
    'scripts/migrate.mjs',
    'scripts/provision-runtime.mjs',
    'prisma/seeds/admin.mjs',
  ]) {
    const result = spawnSync(process.execPath, [script], {
      env: childEnv,
      encoding: 'utf8',
      timeout: 60000,
    });
    if (result.status !== 0)
      throw new Error(
        `Demo setup failed at ${script}; raw output withheld. Retained synthetic database: ${name}`,
      );
  }
  const client = new pg.Client({
    connectionString: owner.toString(),
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
  });
  try {
    await client.connect();
  } catch (error) {
    await client.end();
    throw error;
  }
  return {
    name,
    client,
    ownerUrl: owner.toString(),
    runtimeUrl: runtime.toString(),
    accounts,
  };
}
