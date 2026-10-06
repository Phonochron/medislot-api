import { afterEach, describe, expect, it } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from '../helpers/create-test-app';

describe('Foundation HTTP contract (dependency probes stubbed)', () => {
  let app: INestApplication;
  afterEach(async () => {
    await app?.close();
  });

  it('returns live status, security headers and a locally generated request ID', async () => {
    app = await createTestApp();
    const response = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('X-Request-Id', 'untrusted');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: { status: 'ok' },
      message: 'Request successful',
    });
    expect(response.headers['x-request-id']).toMatch(/^[\da-f-]{36}$/);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('returns degraded readiness when only Redis is unavailable', async () => {
    app = await createTestApp({ redis: false });
    const response = await request(app.getHttpServer()).get(
      '/api/v1/health/ready',
    );
    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('degraded');
  });

  it('returns a controlled 503 without connection information when PostgreSQL is unavailable', async () => {
    app = await createTestApp({ database: false });
    const response = await request(app.getHttpServer()).get(
      '/api/v1/health/ready',
    );
    expect(response.status).toBe(503);
    expect(response.body.code).toBe('DATABASE_UNAVAILABLE');
    expect(response.body.requestId).toBe(response.headers['x-request-id']);
    expect(JSON.stringify(response.body)).not.toContain('postgresql');
  });

  it('wraps unknown routes consistently and restricts CORS origins', async () => {
    app = await createTestApp();
    const response = await request(app.getHttpServer())
      .get('/api/v1/missing')
      .set('Origin', 'https://untrusted.example');
    expect(response.status).toBe(404);
    expect(response.body.code).toBe('RESOURCE_NOT_FOUND');
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    const allowed = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('Origin', 'http://localhost:3001');
    expect(allowed.headers['access-control-allow-origin']).toBe(
      'http://localhost:3001',
    );
  });

  it('rate limits non-health routes without Redis', async () => {
    app = await createTestApp({ redis: false });
    for (let index = 0; index < 100; index++)
      await request(app.getHttpServer()).get('/api/v1/test-probe');
    const response = await request(app.getHttpServer()).get(
      '/api/v1/test-probe',
    );
    expect(response.status).toBe(429);
    expect(response.body.code).toBe('RATE_LIMIT_EXCEEDED');
  });

  it('rejects invalid and unknown input fields', async () => {
    app = await createTestApp();
    const response = await request(app.getHttpServer())
      .post('/api/v1/test-probe')
      .send({ email: 'invalid', role: 'ADMIN' });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(response.body.message).toEqual(
      expect.arrayContaining([
        'property role should not exist',
        'email must be an email',
      ]),
    );
  });

  it('hides unexpected exception details', async () => {
    app = await createTestApp();
    const response = await request(app.getHttpServer()).get(
      '/api/v1/test-probe/error',
    );
    expect(response.status).toBe(500);
    expect(response.body.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(response.body)).not.toContain('sensitive-password');
  });

  it('returns a request ID and controlled error for malformed JSON', async () => {
    app = await createTestApp();
    const response = await request(app.getHttpServer())
      .post('/api/v1/test-probe')
      .set('Content-Type', 'application/json')
      .send('{"secret":"private-token",invalid');
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(response.body.requestId).toBe(response.headers['x-request-id']);
    expect(JSON.stringify(response.body)).not.toContain('private-token');
  });

  it('rejects bodies exceeding 32 KiB with a controlled 413', async () => {
    app = await createTestApp();
    const response = await request(app.getHttpServer())
      .post('/api/v1/test-probe')
      .send({ email: 'a'.repeat(33_000) });
    expect(response.status).toBe(413);
    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(response.body.requestId).toBe(response.headers['x-request-id']);
  });
});
