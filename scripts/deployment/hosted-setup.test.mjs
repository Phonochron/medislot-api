import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import pg from 'pg';

test(
  'real hosted setup replays migrations and preserves bootstrap accounts',
  {
    skip: !process.env.TEST_DATABASE_URL,
    timeout: 180000,
  },
  async () => {
    const source = new URL(process.env.TEST_DATABASE_URL);
    assert.match(source.pathname, /^\/medislot(?:_[a-z0-9]+)*_test$/);
    const suffix = randomUUID().replaceAll('-', '');
    const database = `medislot_demo_${suffix}_test`;
    const role = `medislot_demo_${suffix}`;
    const owner = new URL(source);
    owner.pathname = '/postgres';
    const admin = new pg.Client({
      connectionString: owner.toString(),
      connectionTimeoutMillis: 5000,
    });
    await admin.connect();
    try {
      // Names are generated locally, validated and never derived from user input.
      assert.match(database, /^[a-z0-9_]+$/);
      await admin.query(`CREATE DATABASE "${database}"`);
    } finally {
      await admin.end();
    }
    owner.pathname = `/${database}`;
    const runtimePassword = randomBytes(24).toString('hex');
    const adminPassword = randomBytes(24).toString('hex');
    const env = {
      ...process.env,
      NODE_ENV: 'production',
      ALLOW_HOSTED_DEMO_SETUP: 'true',
      MIGRATION_DATABASE_URL: owner.toString(),
      DB_RUNTIME_ROLE: role,
      DB_RUNTIME_PASSWORD: runtimePassword,
      DB_PUBLISHER_ROLE: `${role}_publisher`,
      DB_PUBLISHER_PASSWORD: randomBytes(24).toString('hex'),
      BOOTSTRAP_ADMIN_EMAIL: 'admin.demo@example.invalid',
      BOOTSTRAP_ADMIN_PASSWORD: adminPassword,
    };
    const client = new pg.Client({
      connectionString: owner.toString(),
      connectionTimeoutMillis: 5000,
    });
    await client.connect();
    try {
      const run = () => {
        const result = spawnSync(
          process.execPath,
          ['scripts/prepare-hosted-demo.mjs'],
          { env, encoding: 'utf8', timeout: 60000 },
        );
        assert.equal(
          result.status,
          0,
          'Hosted setup must succeed; raw child output withheld',
        );
        assert.ok(
          !`${result.stdout}${result.stderr}`.includes(runtimePassword),
        );
        assert.ok(!`${result.stdout}${result.stderr}`.includes(adminPassword));
      };
      run();
      const before = (
        await client.query(
          "SELECT id,password_hash FROM users WHERE role='ADMIN'",
        )
      ).rows;
      assert.equal(before.length, 1);
      env.BOOTSTRAP_ADMIN_PASSWORD = randomBytes(24).toString('hex');
      run();
      const after = (
        await client.query(
          "SELECT id,password_hash FROM users WHERE role='ADMIN'",
        )
      ).rows;
      assert.deepEqual(after, before);
      assert.equal(
        (await client.query('SELECT count(*)::int AS count FROM doctors'))
          .rows[0].count,
        1,
      );
      assert.equal(
        (
          await client.query(
            "SELECT count(*)::int AS count FROM schedules WHERE status = 'AVAILABLE' AND start_time > now()",
          )
        ).rows[0].count,
        56,
      );
      assert.equal(
        (
          await client.query(
            'SELECT count(*)::int AS count FROM _prisma_migrations WHERE finished_at IS NOT NULL',
          )
        ).rows[0].count,
        7,
      );
      const permissions = (
        await client.query(
          'SELECT rolsuper,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname=$1',
          [role],
        )
      ).rows[0];
      assert.deepEqual(permissions, {
        rolsuper: false,
        rolcreatedb: false,
        rolcreaterole: false,
      });
      const privileges = (
        await client.query(
          "SELECT has_table_privilege($1,'users','INSERT') AS users_insert,has_table_privilege($1,'notification_outbox','UPDATE') AS outbox_update",
          [role],
        )
      ).rows[0];
      assert.deepEqual(privileges, {
        users_insert: true,
        outbox_update: false,
      });
    } finally {
      await client.end();
    }
    // Retain this fresh synthetic database; no existing database is reset/dropped.
  },
);
