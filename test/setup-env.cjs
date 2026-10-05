// Loaded before modules: ConfigModule validates during AppModule evaluation.
Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://test:test@localhost:5432/medislot_test',
  REDIS_URL: 'redis://localhost:6379',
  JWT_SECRET: 'test-secret-with-at-least-thirty-two-characters',
  CORS_ORIGINS: 'http://localhost:3001',
  LOG_LEVEL: 'error',
});
