import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hostedSetupConfiguration,
  deploymentOrigin,
  deploymentVerificationOptions,
} from './configuration.mjs';
import { verifyDeployment } from './verify.mjs';

const env = {
  ALLOW_HOSTED_DEMO_SETUP: 'true',
  MIGRATION_DATABASE_URL:
    'postgresql://owner:synthetic-owner@localhost:5432/medislot_demo',
  DB_RUNTIME_ROLE: 'medislot_demo_app',
  DB_RUNTIME_PASSWORD: 'synthetic-runtime-password-for-tests',
  BOOTSTRAP_ADMIN_EMAIL: 'admin.demo@example.invalid',
  BOOTSTRAP_ADMIN_PASSWORD: 'synthetic-admin-password-for-tests',
};

test('hosted setup requires opt-in and refuses databases outside demo namespace', () => {
  assert.throws(() =>
    hostedSetupConfiguration({ ...env, ALLOW_HOSTED_DEMO_SETUP: 'false' }),
  );
  for (const value of [
    'not-a-url',
    'redis://localhost/medislot_demo',
    'postgresql://owner@localhost/medislot_local',
  ])
    assert.throws(() =>
      hostedSetupConfiguration({ ...env, MIGRATION_DATABASE_URL: value }),
    );
});
test('runtime credentials are distinct from owner while connection options are retained', () => {
  const config = hostedSetupConfiguration({
    ...env,
    MIGRATION_DATABASE_URL: `${env.MIGRATION_DATABASE_URL}?sslmode=require`,
  });
  const runtime = new URL(config.runtimeUrl);
  assert.equal(runtime.username, env.DB_RUNTIME_ROLE);
  assert.equal(runtime.password, env.DB_RUNTIME_PASSWORD);
  assert.equal(runtime.searchParams.get('sslmode'), 'require');
  assert.throws(() =>
    hostedSetupConfiguration({ ...env, DB_RUNTIME_ROLE: 'owner' }),
  );
  assert.throws(() =>
    hostedSetupConfiguration({ ...env, DB_RUNTIME_PASSWORD: 'short' }),
  );
});
test('cloud setup requires direct Neon TLS and refuses insecure or pooled owner URLs', () => {
  for (const host of [
    'ep-demo.aws.neon.tech',
    'ep-demo-pooler.aws.neon.tech',
    'other.example.com',
  ]) {
    const value = `postgresql://owner:synthetic@${host}/medislot_demo`;
    assert.throws(() =>
      hostedSetupConfiguration({ ...env, MIGRATION_DATABASE_URL: value }),
    );
    if (host === 'ep-demo.aws.neon.tech')
      assert.ok(
        hostedSetupConfiguration({
          ...env,
          MIGRATION_DATABASE_URL: `${value}?sslmode=require`,
        }),
      );
    else
      assert.throws(() =>
        hostedSetupConfiguration({
          ...env,
          MIGRATION_DATABASE_URL: `${value}?sslmode=require`,
        }),
      );
  }
});
test('hosted bootstrap rejects real email domains and invalid bcrypt password lengths', () => {
  assert.throws(() =>
    hostedSetupConfiguration({
      ...env,
      BOOTSTRAP_ADMIN_EMAIL: 'admin@example.com',
    }),
  );
  assert.throws(() =>
    hostedSetupConfiguration({ ...env, BOOTSTRAP_ADMIN_PASSWORD: 'short' }),
  );
  assert.throws(() =>
    hostedSetupConfiguration({
      ...env,
      BOOTSTRAP_ADMIN_PASSWORD: 'x'.repeat(73),
    }),
  );
});
test('public verification rejects credentials, redirects targets and insecure remote URLs', () => {
  for (const url of [
    'http://example.com',
    'https://user:secret@example.com',
    'https://example.com/api',
    'https://example.com?secret=hidden',
    'https://example.com#token',
    undefined,
  ])
    assert.throws(() => deploymentOrigin(url));
  assert.equal(
    deploymentOrigin('https://demo.example.com/'),
    'https://demo.example.com',
  );
  assert.equal(
    deploymentOrigin('http://127.0.0.1:3000'),
    'http://127.0.0.1:3000',
  );
});

function fakeDeployment({
  redis = 'up',
  version = '1.0.0',
  privateStatus = 401,
  assetStatus = 200,
  hasNext = true,
} = {}) {
  return async (url, options) => {
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    const path = new URL(url).pathname;
    let body = { success: true, data: [] };
    let status = 200;
    if (path.endsWith('/live'))
      body = { success: true, data: { status: 'ok' } };
    if (path.endsWith('/ready'))
      body = {
        success: true,
        data: {
          status: redis === 'up' ? 'ok' : 'degraded',
          dependencies: { database: 'up', redis },
        },
      };
    if (path.endsWith('docs-json'))
      body = {
        info: { version },
        paths: {
          '/api/v1/appointments': { post: {} },
          ...(hasNext && { '/api/v1/appointments/me/next': { get: {} } }),
        },
        components: { securitySchemes: { bearer: { scheme: 'bearer' } } },
      };
    if (
      path.endsWith('/patients/me') ||
      path.endsWith('/appointments/me/next')
    ) {
      status = privateStatus;
      body = { success: false, message: 'synthetic-private-body' };
    }
    if (/\/api\/docs\/swagger-ui/.test(path)) status = assetStatus;
    return {
      status,
      json: async () => body,
      text: async () =>
        path.endsWith('.css')
          ? '.swagger-ui {}'
          : path.endsWith('.js')
            ? 'SwaggerUIBundle SwaggerUIStandalonePreset'
            : '<div id="swagger-ui"></div>',
    };
  };
}
test('verification checks Swagger assets and records only GET checks without raw response bodies', async () => {
  const report = await verifyDeployment(
    'https://demo.example.com',
    '1.0.0',
    fakeDeployment(),
  );
  assert.equal(report.steps.length, 12);
  assert.ok(report.steps.every(({ method }) => method === 'GET'));
  assert.ok(!JSON.stringify(report).includes('synthetic-private-body'));
});
test('verification rejects missing Swagger assets even when the HTML is available', async () => {
  await assert.rejects(
    verifyDeployment(
      'https://demo.example.com',
      '1.0.0',
      fakeDeployment({ assetStatus: 404 }),
    ),
    /Unexpected HTTP status/,
  );
});
test('verification fails on degraded dependencies, stale version and exposed private route', async () => {
  for (const settings of [
    { redis: 'down' },
    { version: '0.1.0' },
    { privateStatus: 200 },
    { hasNext: false },
  ])
    await assert.rejects(() =>
      verifyDeployment(
        'https://demo.example.com',
        '1.0.0',
        fakeDeployment(settings),
      ),
    );
});

test('Render verification accepts intentional Redis fallback only with explicit opt-out', async () => {
  const options = deploymentVerificationOptions({
    DEMO_REQUIRE_REDIS: 'false',
    DEMO_TIMEOUT_MS: '90000',
  });
  const report = await verifyDeployment(
    'https://demo.example.com',
    '1.0.0',
    fakeDeployment({ redis: 'down' }),
    options,
  );
  assert.equal(report.redis, 'down');
  assert.match(report.cache, /fallback/);
  assert.equal(options.timeoutMs, 90000);
  assert.deepEqual(deploymentVerificationOptions({}), {
    requireRedis: true,
    timeoutMs: 10000,
  });
  for (const env of [
    { DEMO_REQUIRE_REDIS: 'maybe' },
    { DEMO_TIMEOUT_MS: '0' },
    { DEMO_TIMEOUT_MS: '120001' },
  ])
    assert.throws(() => deploymentVerificationOptions(env));
});
