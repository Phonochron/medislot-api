import { describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import { MetadataCacheService } from './metadata-cache.service';
import { RedisService } from './redis.service';
import { directoryCacheKey } from './metadata-cache.policy';
import { decodeDoctor, decodeDirectory } from './metadata-codecs';
import { PaginatedResult } from '../../common/http/paginated-result';

function fixture() {
  const redis = {
    get: jest.fn<RedisService['get']>().mockResolvedValue(null),
    set: jest.fn<RedisService['set']>().mockResolvedValue('OK'),
    remove: jest.fn<RedisService['remove']>().mockResolvedValue(1),
  };
  const cache = new MetadataCacheService(redis as unknown as RedisService);
  const entry = {
    key: 'doctor:synthetic',
    ttl: 300,
    decode: (value: unknown) => String(value),
  };
  const load = jest.fn<() => Promise<string>>().mockResolvedValue('fresh');
  return { redis, cache, entry, load };
}

describe('Public metadata cache', () => {
  it('miss fills with atomic TTL; hit avoids loader', async () => {
    const { redis, cache, entry, load } = fixture();
    expect(await cache.remember(entry, load)).toBe('fresh');
    expect(redis.set).toHaveBeenCalledWith(entry.key, '"fresh"', 300);
    redis.get.mockResolvedValue('"cached"');
    expect(await cache.remember(entry, load)).toBe('cached');
    expect(load).toHaveBeenCalledTimes(1);
  });
  it('read/write/invalidation failures fall back without exposing raw errors', async () => {
    const warning = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    try {
      const { redis, cache, entry, load } = fixture();
      redis.get.mockRejectedValue(new Error('redis://private-password@host'));
      redis.set.mockRejectedValue(new Error('private payload'));
      redis.remove.mockRejectedValue(new Error('credentials'));
      expect(await cache.remember(entry, load)).toBe('fresh');
      await expect(cache.invalidate(entry.key)).resolves.toBeUndefined();
      expect(warning).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(warning.mock.calls)).not.toMatch(
        /password|payload|credentials|synthetic/,
      );
    } finally {
      warning.mockRestore();
    }
  });
  it('database errors propagate and never populate cache', async () => {
    const { redis, cache, entry, load } = fixture();
    load.mockRejectedValue(new Error('database failed'));
    await expect(cache.remember(entry, load)).rejects.toThrow(
      'database failed',
    );
    expect(redis.set).not.toHaveBeenCalled();
  });
  it('corrupt payload falls back and oversized data bypasses SET', async () => {
    const warning = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    try {
      const { redis, cache, entry, load } = fixture();
      redis.get.mockResolvedValue('{broken');
      expect(await cache.remember(entry, load)).toBe('fresh');
      redis.set.mockClear();
      redis.get.mockResolvedValue(null);
      load.mockResolvedValue('x'.repeat(1024 * 1024));
      await cache.remember(entry, load);
      expect(redis.set).not.toHaveBeenCalled();
    } finally {
      warning.mockRestore();
    }
  });
  it('concurrent fill after invalidation uses bounded TTL, as accepted by PRD', async () => {
    const { redis, cache, entry } = fixture();
    let finish!: (value: string) => void;
    const pending = cache.remember(
      entry,
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    );
    await Promise.resolve();
    await cache.invalidate(entry.key);
    finish('old public metadata');
    await pending;
    expect(redis.set).toHaveBeenCalledWith(
      entry.key,
      '"old public metadata"',
      300,
    );
  });
  it('normalizes bounded directory keys and bypasses availability/name/deep pagination', () => {
    const base = { page: 1, limit: 20 };
    expect(directoryCacheKey({ ...base, specialityId: 'ABC' })).toBe(
      directoryCacheKey({ ...base, specialityId: 'abc' }),
    );
    for (const extra of [
      { name: 'term' },
      { page: 6 },
      { availableFrom: '2035-01-01' },
      { availableTo: '2035-01-02' },
    ])
      expect(directoryCacheKey({ ...base, ...extra })).toBeNull();
    expect(directoryCacheKey({ ...base, page: 5 })).not.toBeNull();
  });
  it('hydrates dates, strips private fields and reconstructs pagination class', () => {
    const doctor = {
      id: 'id',
      fullName: 'Public',
      bio: null,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      speciality: { id: 's', name: 'Public', description: null },
      passwordHash: 'secret',
      userId: 'private',
    };
    const decoded = decodeDoctor(doctor);
    expect(decoded.createdAt).toBeInstanceOf(Date);
    expect(decoded).not.toHaveProperty('passwordHash');
    expect(decoded).not.toHaveProperty('userId');
    expect(
      decodeDirectory({
        data: [doctor],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      }),
    ).toBeInstanceOf(PaginatedResult);
    expect(() => decodeDoctor({ ...doctor, createdAt: 'invalid' })).toThrow();
  });
});
