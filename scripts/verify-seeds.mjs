import { randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { compare, getRounds } from 'bcryptjs';
import pg from 'pg';

const url = process.env.SEED_TEST_DATABASE_URL;
if (
  !url ||
  !/^medislot_replay_[a-f0-9]{32}_test$/.test(new URL(url).pathname.slice(1))
)
  throw new Error('Fresh replay test database required');
const client = new pg.Client({ connectionString: url });
await client.connect();
const run = (script, extra = {}) =>
  spawnSync(process.execPath, [script], {
    env: { ...process.env, DATABASE_URL: url, NODE_ENV: 'test', ...extra },
    stdio: 'pipe',
  }).status;
try {
  if (
    (
      await client.query(
        "SELECT count(*)::int AS count FROM users WHERE role='ADMIN'",
      )
    ).rows[0].count !== 0
  )
    throw new Error(
      'Seed verification requires a fresh database without admins',
    );
  if (
    run('prisma/seeds/demo.mjs', { ALLOW_DEMO_SEED: 'false' }) !== 1 ||
    run('prisma/seeds/demo.mjs', {
      ALLOW_DEMO_SEED: 'true',
      NODE_ENV: 'production',
    }) !== 1
  )
    throw new Error('Demo seed safety guards failed');
  if (
    run('prisma/seeds/demo.mjs', { ALLOW_DEMO_SEED: 'true' }) !== 0 ||
    run('prisma/seeds/demo.mjs', { ALLOW_DEMO_SEED: 'true' }) !== 0
  )
    throw new Error('Opt-in/repeat demo seed failed');
  const demo = await client.query(
    'SELECT password_hash FROM users WHERE email=ANY($1)',
    [['doctor.demo@example.invalid', 'patient.demo@example.invalid']],
  );
  if (
    demo.rowCount !== 2 ||
    demo.rows.some((row) => getRounds(row.password_hash) !== 12)
  )
    throw new Error('Synthetic seed count/password hashing failed');
  const email = `seed-check-${randomUUID()}@example.invalid`,
    password = randomBytes(24).toString('hex');
  const env = {
    BOOTSTRAP_ADMIN_EMAIL: email,
    BOOTSTRAP_ADMIN_PASSWORD: password,
  };
  if (run('prisma/seeds/admin.mjs', env) !== 0)
    throw new Error('Admin bootstrap failed');
  const before = (
    await client.query('SELECT password_hash,role FROM users WHERE email=$1', [
      email,
    ])
  ).rows[0];
  if (
    before.role !== 'ADMIN' ||
    getRounds(before.password_hash) !== 12 ||
    !(await compare(password, before.password_hash))
  )
    throw new Error('Bootstrap password/role mismatch');
  if (run('prisma/seeds/admin.mjs', env) !== 1)
    throw new Error('Repeat bootstrap must be refused');
  const after = (
    await client.query('SELECT password_hash FROM users WHERE email=$1', [
      email,
    ])
  ).rows[0];
  if (after.password_hash !== before.password_hash)
    throw new Error('Bootstrap unexpectedly changed existing admin');
  console.log(
    JSON.stringify({
      demoOptIn: true,
      demoRepeat: 'idempotent',
      productionDemo: 'refused',
      bcryptCost: 12,
      adminBootstrap: true,
      repeatBootstrap: 'refused without mutation',
    }),
  );
} finally {
  await client.end();
}
