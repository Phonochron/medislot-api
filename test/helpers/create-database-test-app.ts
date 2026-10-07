import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { jest } from '@jest/globals';
import { RedisService } from '../../src/infrastructure/cache/redis.service';

export async function createDatabaseTestApp(
  secret: string,
  redisUrl = 'redis://127.0.0.1:0',
  redis?: Pick<RedisService, 'get' | 'set' | 'remove' | 'available'>,
) {
  const owner = process.env.TEST_DATABASE_URL;
  if (
    !owner ||
    !/^medislot(?:_[a-z0-9]+)*_test$/.test(new URL(owner).pathname.slice(1))
  )
    throw new Error('A dedicated TEST_DATABASE_URL is required');
  const runtime = new URL(owner);
  runtime.username = process.env.DB_RUNTIME_ROLE ?? 'medislot_test_app';
  runtime.password = process.env.DB_RUNTIME_PASSWORD ?? '';
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: runtime.toString(),
    JWT_SECRET: secret,
    JWT_EXPIRES_IN: '15m',
    REDIS_URL: redisUrl,
    CORS_ORIGINS: 'http://localhost:3001',
    LOG_LEVEL: 'error',
  });
  // Load after setting test environment; use Jest's CommonJS loader so no
  // native ESM/experimental VM support is needed for the test application.
  const { AppModule } = jest.requireActual<
    typeof import('../../src/app.module')
  >('../../src/app.module');
  const { configureApplication } = jest.requireActual<
    typeof import('../../src/config/configure-application')
  >('../../src/config/configure-application');
  const builder = Test.createTestingModule({
    imports: [AppModule],
  });
  if (redis) builder.overrideProvider(RedisService).useValue(redis);
  const module = await builder.compile();
  const app = module.createNestApplication<NestExpressApplication>({
    bodyParser: false,
  });
  configureApplication(app);
  await app.init();
  // Keep one listener for the suite. Supertest otherwise starts and closes
  // the shared server per request, which can reset other concurrent requests.
  await app.listen(0, '127.0.0.1');
  return app;
}
