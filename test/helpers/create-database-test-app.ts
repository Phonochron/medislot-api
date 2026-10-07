import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { jest } from '@jest/globals';

export async function createDatabaseTestApp(secret: string) {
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
    REDIS_URL: 'redis://127.0.0.1:6379',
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
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = module.createNestApplication<NestExpressApplication>({
    bodyParser: false,
  });
  configureApplication(app);
  await app.init();
  return app;
}
