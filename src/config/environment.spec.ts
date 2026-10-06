import { describe, expect, it } from '@jest/globals';
import { validateEnvironment } from './environment';

const valid = {
  DATABASE_URL: 'postgresql://user:password@localhost:5432/test',
  REDIS_URL: 'redis://localhost:6379',
  JWT_SECRET: 'a-secure-test-secret-with-at-least-32-characters',
  CORS_ORIGINS: 'http://localhost:3001,https://example.com',
};

describe('environment validation', () => {
  it('normalizes defaults and explicit origins', () => {
    expect(validateEnvironment(valid)).toMatchObject({
      PORT: 3000,
      NODE_ENV: 'development',
      CORS_ORIGINS: ['http://localhost:3001', 'https://example.com'],
    });
  });
  it.each([
    ['PORT', '0'],
    ['PORT', '1.5'],
    ['NODE_ENV', 'other'],
    ['DATABASE_URL', 'https://example.com'],
    ['REDIS_URL', 'invalid'],
    ['JWT_SECRET', 'replace-with-a-random-secret-of-at-least-32-characters'],
    ['CORS_ORIGINS', '*'],
    ['CORS_ORIGINS', 'https://example.com/path'],
    ['JWT_EXPIRES_IN', '0m'],
    ['LOG_LEVEL', 'verbose'],
  ])('rejects invalid %s without leaking its value', (key, value) => {
    expect(() => validateEnvironment({ ...valid, [key]: value })).toThrow(
      'Invalid environment',
    );
  });
  it('fails closed when required configuration is missing', () => {
    expect(() => validateEnvironment({})).toThrow('DATABASE_URL is required');
  });
});
