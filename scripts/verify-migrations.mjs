import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import pg from 'pg';

const source = process.env.TEST_DATABASE_URL;
if (
  !source ||
  !/^medislot(?:_[a-z0-9]+)*_test$/.test(new URL(source).pathname.slice(1))
)
  throw new Error('Dedicated TEST_DATABASE_URL owner connection required');
const name = `medislot_replay_${randomUUID().replaceAll('-', '')}_test`;
const adminUrl = new URL(source);
adminUrl.pathname = '/postgres';
const admin = new pg.Client({ connectionString: adminUrl.toString() });
await admin.connect();
try {
  await admin.query(`CREATE DATABASE "${name}"`);
} finally {
  await admin.end();
}
const url = new URL(source);
url.pathname = `/${name}`;
for (let pass = 0; pass < 2; pass++) {
  const result = spawnSync(process.execPath, ['scripts/migrate.mjs'], {
    env: {
      ...process.env,
      MIGRATION_DATABASE_URL: url.toString(),
      DATABASE_URL: url.toString(),
    },
    stdio: 'pipe',
    encoding: 'utf8',
  });
  if (result.status !== 0)
    throw new Error(
      'Fresh migration/repeat deploy failed; credentials and raw output withheld',
    );
}
const client = new pg.Client({ connectionString: url.toString() });
await client.connect();
try {
  const expected = (
    await readdir('prisma/migrations', { withFileTypes: true })
  ).filter((entry) => entry.isDirectory()).length;
  const applied = await client.query(
    'SELECT count(*)::int AS count FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL',
  );
  if (applied.rows[0].count !== expected)
    throw new Error('Migration count mismatch');
  const extension = await client.query(
    "SELECT 1 FROM pg_extension WHERE extname='btree_gist'",
  );
  const constraints = await client.query(
    'SELECT conname FROM pg_constraint WHERE conname=ANY($1)',
    [['appointments_patient_no_overlap', 'schedules_doctor_no_overlap']],
  );
  const index = await client.query(
    "SELECT to_regclass('public.appointments_one_active_per_schedule') IS NOT NULL AS present",
  );
  const functions = await client.query(
    "SELECT proname,prosecdef FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname=ANY($1)",
    [['write_schedule', 'create_appointment', 'reschedule_appointment']],
  );
  if (
    !extension.rowCount ||
    constraints.rowCount !== 2 ||
    !index.rows[0].present ||
    functions.rowCount !== 3 ||
    functions.rows.some((row) => row.prosecdef)
  )
    throw new Error('Fresh schema invariant/helper checks failed');
  const outbox = await client.query(
    "SELECT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='appointment_notification_outbox' AND tgrelid='appointment_audits'::regclass AND tgenabled='O') AS trigger, to_regclass('notification_outbox') IS NOT NULL AS present",
  );
  if (!outbox.rows[0].trigger || !outbox.rows[0].present)
    throw new Error('Notification outbox migration missing');
  console.log(
    JSON.stringify({
      database: name,
      migrations: expected,
      repeatDeploy: 'unchanged',
      btreeGist: true,
      exclusionConstraints: 2,
      activeUniqueIndex: true,
      invokerHelpers: 3,
      notificationOutbox: true,
    }),
  );
} finally {
  await client.end();
}
const seed = spawnSync(process.execPath, ['scripts/verify-seeds.mjs'], {
  env: { ...process.env, SEED_TEST_DATABASE_URL: url.toString() },
  stdio: 'pipe',
  encoding: 'utf8',
});
if (seed.status !== 0)
  throw new Error('Fresh database seed safety verification failed');
console.log(seed.stdout.trim());
// Retained synthetic replay database; never reset/drop an existing database.
