import { spawnSync } from 'node:child_process';
import pg from 'pg';
import { hostedSetupConfiguration } from './deployment/configuration.mjs';

let client;
try {
  const { ownerUrl, runtimeUrl } = hostedSetupConfiguration(process.env);
  const run = (script, env) => {
    const result = spawnSync(process.execPath, [script], {
      env: { ...process.env, ...env },
      stdio: 'pipe',
      timeout: 240000,
    });
    if (result.error || result.status !== 0)
      throw new Error('Setup step failed');
    console.log(`Completed: ${script}`);
  };
  run('scripts/migrate.mjs', { DATABASE_URL: ownerUrl });
  run('scripts/provision-runtime.mjs', { DATABASE_URL: ownerUrl });
  client = new pg.Client({
    connectionString: ownerUrl,
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
  });
  await client.connect();
  const { rows } = await client.query(
    "SELECT count(*)::int AS count FROM users WHERE role='ADMIN'",
  );
  if (rows[0].count === 0)
    run('prisma/seeds/admin.mjs', { DATABASE_URL: runtimeUrl });
  else
    console.log(
      'Existing administrator preserved; bootstrap credentials were not applied.',
    );
  run('prisma/seeds/demo.mjs', {
    DATABASE_URL: runtimeUrl,
    NODE_ENV: 'development',
    ALLOW_DEMO_SEED: 'true',
  });
  console.log('Hosted synthetic demo setup complete. No credentials logged.');
} catch {
  console.error(
    'Hosted demo setup failed; verify opt-in, dedicated database, owner privileges and private bootstrap configuration. Raw errors withheld.',
  );
  process.exitCode = 1;
} finally {
  await client?.end();
}
