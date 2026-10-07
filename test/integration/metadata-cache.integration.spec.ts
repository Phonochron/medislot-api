import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Pool } from 'pg';
import request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import { fixtures, integrationPool } from '../helpers/database-fixtures';
import { createDatabaseTestApp } from '../helpers/create-database-test-app';
import { DoctorsService } from '../../src/modules/doctors/doctors.service';
import { SpecialitiesService } from '../../src/modules/specialities/specialities.service';
import { UsersService } from '../../src/modules/users/users.service';
import { doctorCacheKey } from '../../src/infrastructure/cache/metadata-cache.policy';

// A controllable cache double + real PostgreSQL tests application behavior.
// Redis command semantics are verified separately with TEST_REDIS_URL.
describe('Metadata cache with real PostgreSQL', () => {
  let app: NestExpressApplication,
    pool: Pool,
    f: Awaited<ReturnType<typeof fixtures>>;
  let doctorUserId: string, specialityId: string, adminId: string;
  const values = new Map<string, string>();
  const writes: { key: string; ttl: number }[] = [];
  let reads = 0;
  let down = false;
  let checkRemoval: (() => Promise<void>) | undefined;
  const redis = {
    async get(key: string) {
      reads++;
      if (down) throw new Error('Unavailable');
      return values.get(key) ?? null;
    },
    async set(key: string, value: string, ttl: number) {
      if (down) throw new Error('Unavailable');
      values.set(key, value);
      writes.push({ key, ttl });
    },
    async remove(key: string) {
      await checkRemoval?.();
      if (down) throw new Error('Unavailable');
      values.delete(key);
    },
    async available() {
      return !down;
    },
  };
  beforeAll(async () => {
    pool = integrationPool();
    f = await fixtures(pool);
    const row = (
      await pool.query(
        'SELECT user_id,speciality_id FROM doctors WHERE id=$1',
        [f.doctorId],
      )
    ).rows[0];
    doctorUserId = row.user_id;
    specialityId = row.speciality_id;
    adminId = await f.user('ADMIN');
    app = await createDatabaseTestApp(
      'synthetic-metadata-cache-secret-with-32-characters',
      undefined,
      redis,
    );
  });
  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });
  it('detail hit preserves HTTP output, TTL and private field exclusion', async () => {
    const path = `/api/v1/doctors/${f.doctorId}`;
    const first = await request(app.getHttpServer()).get(path).expect(200);
    const second = await request(app.getHttpServer()).get(path).expect(200);
    expect(second.body).toEqual(first.body);
    expect(
      writes.filter((row) => row.key === doctorCacheKey(f.doctorId)),
    ).toEqual([{ key: doctorCacheKey(f.doctorId), ttl: 300 }]);
    expect(first.body.data).not.toHaveProperty('userId');
    expect(first.body.data).not.toHaveProperty('licenseNumber');
  });
  it('doctor invalidation happens after commit and rejected writes retain cache', async () => {
    checkRemoval = async () => {
      expect(
        (
          await pool.query('SELECT full_name FROM doctors WHERE id=$1', [
            f.doctorId,
          ])
        ).rows[0].full_name,
      ).toBe('Committed Metadata');
    };
    await app
      .get(DoctorsService)
      .update(f.doctorId, { fullName: 'Committed Metadata' });
    checkRemoval = undefined;
    expect(values.has(doctorCacheKey(f.doctorId))).toBe(false);
    await app.get(DoctorsService).publicDetail(f.doctorId);
    await expect(
      app.get(DoctorsService).update(f.doctorId, {
        specialityId: '00000000-0000-4000-8000-000000000001',
      }),
    ).rejects.toThrow();
    expect(values.has(doctorCacheKey(f.doctorId))).toBe(true);
  });
  it('paginated cache hit keeps top-level meta; filtered/deep reads bypass cache', async () => {
    const path = `/api/v1/doctors?specialityId=${specialityId}`;
    const first = await request(app.getHttpServer()).get(path).expect(200);
    const second = await request(app.getHttpServer()).get(path).expect(200);
    expect(second.body).toEqual(first.body);
    expect(second.body.meta.total).toBeGreaterThan(0);
    const count = writes.length;
    const readCount = reads;
    for (const suffix of [
      '&name=Committed',
      '&page=6',
      '&availableFrom=2038-01-01T00:00:00Z&availableTo=2038-01-02T00:00:00Z',
    ])
      await request(app.getHttpServer())
        .get(path + suffix)
        .expect(200);
    expect(writes).toHaveLength(count);
    await request(app.getHttpServer())
      .get(`/api/v1/doctors/${f.doctorId}/schedules`)
      .expect(200);
    expect(reads).toBe(readCount);
  });
  it('speciality list shares one key across pages and invalidates after mutation', async () => {
    const service = app.get(SpecialitiesService);
    await service.list({ page: 1, limit: 20 });
    await service.list({ page: 2, limit: 10 });
    expect(writes.filter((row) => row.key === 'specialities:list')).toEqual([
      { key: 'specialities:list', ttl: 1800 },
    ]);
    await service.update(specialityId, {
      description: 'Updated public metadata',
    });
    expect(values.has('specialities:list')).toBe(false);
    expect(
      (await service.list({ page: 1, limit: 100 })).data.find(
        (row) => row.id === specialityId,
      )?.description,
    ).toBe('Updated public metadata');
    const created = await service.create({
      name: `Synthetic Cache ${f.doctorId}`,
    });
    expect(values.has('specialities:list')).toBe(false);
    await service.list({ page: 1, limit: 20 });
    await service.remove(created.id);
    expect(values.has('specialities:list')).toBe(false);
    await service.list({ page: 1, limit: 20 });
    await expect(service.remove(specialityId)).rejects.toThrow();
    expect(values.has('specialities:list')).toBe(true);
  });
  it('Redis outage does not roll back committed doctor changes and readiness degrades', async () => {
    down = true;
    try {
      await app
        .get(DoctorsService)
        .update(f.doctorId, { fullName: 'Committed During Outage' });
      expect(
        (await app.get(DoctorsService).publicDetail(f.doctorId)).fullName,
      ).toBe('Committed During Outage');
      const ready = await request(app.getHttpServer())
        .get('/api/v1/health/ready')
        .expect(200);
      expect(ready.body.data.status).toBe('degraded');
    } finally {
      down = false;
    }
  });
  it('user profile changes invalidate detail; deactivation rejects cached detail and JWT', async () => {
    const users = app.get(UsersService);
    await users.update(
      doctorUserId,
      { fullName: 'User Profile Mutation' },
      { id: adminId, role: 'ADMIN' },
    );
    expect(values.has(doctorCacheKey(f.doctorId))).toBe(false);
    await app.get(DoctorsService).publicDetail(f.doctorId);
    const jwt = new JwtService({
      secret: 'synthetic-metadata-cache-secret-with-32-characters',
    });
    const token = jwt.sign(
      {},
      {
        subject: doctorUserId,
        issuer: 'medislot-api',
        audience: 'medislot-api',
        algorithm: 'HS256',
        expiresIn: 900,
      },
    );
    await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .auth(token, { type: 'bearer' })
      .expect(200);
    await users.update(
      doctorUserId,
      { isActive: false },
      { id: adminId, role: 'ADMIN' },
    );
    for (const unavailable of [false, true]) {
      down = unavailable;
      await request(app.getHttpServer())
        .get(`/api/v1/doctors/${f.doctorId}`)
        .expect(404);
      await request(app.getHttpServer())
        .get('/api/v1/users/me')
        .auth(token, { type: 'bearer' })
        .expect(401);
    }
    down = false;
  });
});
