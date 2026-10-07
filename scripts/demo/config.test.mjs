import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoConfiguration } from './config.mjs';
import { demoHttp } from './http.mjs';

test('demo accepts dedicated owner URLs, optional test fallback, and explicit interactive mode', () => {
  const source = 'postgresql://owner:private@localhost:5432/medislot_demo_test';
  assert.deepEqual(demoConfiguration({ DEMO_DATABASE_URL: source }), {
    source,
    interactive: false,
    rabbitUrl: undefined,
  });
  assert.equal(
    demoConfiguration({ TEST_DATABASE_URL: source, DEMO_INTERACTIVE: 'true' })
      .interactive,
    true,
  );
});
test('demo fails closed before database work for production, missing URL, live database, wrong protocols and ambiguous flags', () => {
  for (const env of [
    {},
    { DEMO_DATABASE_URL: 'postgresql://owner@localhost/medislot' },
    { DEMO_DATABASE_URL: 'http://localhost/medislot_test' },
    {
      NODE_ENV: 'production',
      DEMO_DATABASE_URL: 'postgres://owner@localhost/medislot_test',
    },
    {
      DEMO_DATABASE_URL: 'postgres://owner@localhost/medislot_test',
      DEMO_INTERACTIVE: 'yes',
    },
    {
      DEMO_DATABASE_URL: 'postgres://owner@localhost/medislot_test',
      DEMO_RABBITMQ_URL: 'https://localhost',
    },
  ])
    assert.throws(() => demoConfiguration(env));
});
test('HTTP demo transcript retains only approved step metadata, never tokens, credentials or response bodies', async () => {
  const original = globalThis.fetch;
  const steps = [];
  globalThis.fetch = async () => ({
    status: 200,
    json: async () => ({
      success: true,
      data: {
        accessToken: 'private-jwt',
        email: 'private-email',
        passwordHash: 'private-hash',
      },
    }),
  });
  try {
    const body = await demoHttp('http://localhost', steps, () => {})({
      name: 'Login',
      method: 'POST',
      path: '/auth/login',
      body: { email: 'private-email', password: 'private-password' },
      token: 'private-token',
    });
    assert.equal(body.data.accessToken, 'private-jwt');
    assert.deepEqual(steps, [
      {
        name: 'Login',
        method: 'POST',
        route: '/auth/login',
        status: 200,
        passed: true,
      },
    ]);
    assert.ok(!JSON.stringify(steps).includes('private'));
    globalThis.fetch = async () => ({ status: 500 });
    await assert.rejects(
      demoHttp(
        'http://localhost',
        steps,
      )({ name: 'Unavailable', path: '/health/ready' }),
      /expected HTTP 200, got 500/,
    );
  } finally {
    globalThis.fetch = original;
  }
});
