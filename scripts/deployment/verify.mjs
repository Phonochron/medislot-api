import assert from 'node:assert/strict';
import { deploymentOrigin } from './configuration.mjs';

export async function verifyDeployment(
  origin,
  version,
  fetcher = fetch,
  { requireRedis = true, timeoutMs = 10000 } = {},
) {
  const base = deploymentOrigin(origin);
  const steps = [];
  const get = async (path, status = 200, json = true) => {
    const response = await fetcher(`${base}${path}`, {
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'error',
    });
    assert.equal(response.status, status, `Unexpected HTTP status: ${path}`);
    const body = json ? await response.json() : await response.text();
    steps.push({ method: 'GET', path, status });
    return body;
  };
  const live = await get('/api/v1/health/live');
  assert.equal(live.success, true);
  assert.equal(live.data.status, 'ok');
  const ready = await get('/api/v1/health/ready');
  assert.equal(ready.success, true);
  assert.equal(ready.data.dependencies.database, 'up');
  const redis = ready.data.dependencies.redis;
  assert.ok(['up', 'down'].includes(redis));
  if (requireRedis) assert.equal(redis, 'up');
  assert.equal(ready.data.status, redis === 'up' ? 'ok' : 'degraded');
  assert.match(await get('/api/docs', 200, false), /swagger-ui/i);
  // HTML alone can pass while serverless packaging omits the UI assets.
  for (const [file, marker] of [
    ['swagger-ui.css', /\.swagger-ui/],
    ['swagger-ui-bundle.js', /SwaggerUIBundle/],
    ['swagger-ui-standalone-preset.js', /SwaggerUIStandalonePreset/],
    ['swagger-ui-init.js', /SwaggerUIBundle/],
  ]) {
    assert.match(await get(`/api/docs/${file}`, 200, false), marker);
  }
  const spec = await get('/api/docs-json');
  assert.equal(spec.info.version, version);
  assert.ok(spec.paths['/api/v1/appointments']?.post);
  assert.ok(spec.paths['/api/v1/appointments/me/next']?.get);
  assert.equal(spec.components.securitySchemes.bearer.scheme, 'bearer');
  for (const path of ['/api/v1/specialities', '/api/v1/doctors']) {
    const body = await get(path);
    assert.equal(body.success, true);
    assert.ok(Array.isArray(body.data));
  }
  const privateResponse = await get('/api/v1/patients/me', 401);
  assert.equal(privateResponse.success, false);
  const nextResponse = await get('/api/v1/appointments/me/next', 401);
  assert.equal(nextResponse.success, false);
  return {
    result: 'passed',
    version,
    baseUrl: base,
    database: 'up',
    redis,
    cache:
      redis === 'up'
        ? 'enabled'
        : 'PostgreSQL fallback; Redis intentionally optional',
    steps,
  };
}
