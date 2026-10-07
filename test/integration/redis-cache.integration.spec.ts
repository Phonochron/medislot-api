import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { RedisService } from '../../src/infrastructure/cache/redis.service';
import { MetadataCacheService } from '../../src/infrastructure/cache/metadata-cache.service';
import type { Environment } from '../../src/config/environment';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Pool } from 'pg';
import request from 'supertest';
import { createDatabaseTestApp } from '../helpers/create-database-test-app';
import { fixtures, integrationPool } from '../helpers/database-fixtures';
import {
  doctorCacheKey,
  directoryCacheKey,
} from '../../src/infrastructure/cache/metadata-cache.policy';
import { DoctorsService } from '../../src/modules/doctors/doctors.service';
import { SpecialitiesService } from '../../src/modules/specialities/specialities.service';

const url = process.env.TEST_REDIS_URL;
(url ? describe : describe.skip)(
  'Real Redis cache commands (dedicated database 15)',
  () => {
    let redis: RedisService, observer: Redis;
    let app: NestExpressApplication, pool: Pool;
    const entityKeys: string[] = [];
    const key = `medislot-test:${randomUUID()}`;
    beforeAll(async () => {
      if (new URL(url!).pathname !== '/15')
        throw new Error('TEST_REDIS_URL must target dedicated database 15');
      redis = new RedisService(
        new ConfigService({ REDIS_URL: url! }) as ConfigService<
          Environment,
          true
        >,
      );
      observer = new Redis(url!, {
        connectTimeout: 1000,
        maxRetriesPerRequest: 0,
        retryStrategy: () => null,
      });
      observer.on('error', () => {});
      expect(await redis.available()).toBe(true);
    });
    afterAll(async () => {
      await app?.close();
      await pool?.end();
      if (observer?.status === 'ready' && entityKeys.length)
        await observer.del(...entityKeys);
      if (observer?.status === 'ready') await observer.del(key);
      observer?.disconnect();
      redis?.onModuleDestroy();
    });
    it('cache hit, atomic expiration and explicit entity invalidation', async () => {
      const cache = new MetadataCacheService(redis);
      let calls = 0;
      const entry = { key, ttl: 2, decode: (value: unknown) => String(value) };
      const load = async () => String(++calls);
      expect(await cache.remember(entry, load)).toBe('1');
      expect(await cache.remember(entry, load)).toBe('1');
      expect(await observer.ttl(key)).toBeGreaterThan(0);
      await new Promise((resolve) => setTimeout(resolve, 2100));
      expect(await cache.remember(entry, load)).toBe('2');
      await cache.invalidate(key);
      expect(await observer.exists(key)).toBe(0);
      expect(await cache.remember(entry, load)).toBe('3');
    });
    it('public HTTP cache preserves contracts with real entity TTLs and invalidation', async () => {
      pool = integrationPool();
      const f = await fixtures(pool);
      const specialityId = (
        await pool.query('SELECT speciality_id FROM doctors WHERE id=$1', [
          f.doctorId,
        ])
      ).rows[0].speciality_id as string;
      app = await createDatabaseTestApp(
        'synthetic-real-redis-test-secret-with-32-characters',
        url!,
      );
      const detail = doctorCacheKey(f.doctorId);
      const directory = directoryCacheKey({
        page: 1,
        limit: 20,
        specialityId,
      })!;
      entityKeys.push(detail, directory, 'specialities:list');
      const first = await request(app.getHttpServer())
        .get(`/api/v1/doctors/${f.doctorId}`)
        .expect(200);
      const hit = await request(app.getHttpServer())
        .get(`/api/v1/doctors/${f.doctorId}`)
        .expect(200);
      expect(hit.body).toEqual(first.body);
      expect(await observer.ttl(detail)).toBeGreaterThan(290);
      await request(app.getHttpServer())
        .get(`/api/v1/doctors?specialityId=${specialityId}`)
        .expect(200);
      expect(await observer.ttl(directory)).toBeGreaterThan(50);
      const list = await request(app.getHttpServer())
        .get('/api/v1/specialities')
        .expect(200);
      const cachedList = await request(app.getHttpServer())
        .get('/api/v1/specialities')
        .expect(200);
      expect(cachedList.body).toEqual(list.body);
      expect(await observer.ttl('specialities:list')).toBeGreaterThan(1790);
      await app
        .get(DoctorsService)
        .update(f.doctorId, { fullName: 'Redis Verified Update' });
      expect(await observer.exists(detail)).toBe(0);
      expect(await observer.exists(directory)).toBe(1); // Directory uses TTL, not invalidation.
      await app
        .get(SpecialitiesService)
        .update(specialityId, { description: 'Redis Verified Description' });
      expect(await observer.exists('specialities:list')).toBe(0);
    });
    it('application shutdown stops cache connections permanently', async () => {
      redis.onModuleDestroy();
      expect(await redis.available()).toBe(false);
      await expect(redis.get(key)).rejects.toThrow('Redis stopped');
      expect(await observer.ping()).toBe('PONG');
    });
  },
);
