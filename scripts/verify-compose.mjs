const base = 'http://127.0.0.1:3000';
const get = async (path) => {
  const response = await fetch(`${base}${path}`, {
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok)
    throw new Error(
      `Compose verification failed: ${path} HTTP ${response.status}`,
    );
  return response.json();
};
const ready = await get('/api/v1/health/ready');
if (
  ready.data.status !== 'ok' ||
  ready.data.dependencies.database !== 'up' ||
  ready.data.dependencies.redis !== 'up'
)
  throw new Error('Fresh Compose stack dependencies not ready');
const spec = await get('/api/docs-json');
if (
  !spec.paths['/api/v1/appointments']?.post ||
  !spec.components.schemas.RegisterDto
)
  throw new Error('Built Compose OpenAPI contract missing');
await get('/api/v1/doctors');
await get('/api/v1/specialities');
console.log(
  JSON.stringify({
    freshCompose: 'passed',
    database: 'up',
    redis: 'up',
    openapi: 'present',
    publicReads: 'passed',
  }),
);
