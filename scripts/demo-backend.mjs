import 'dotenv/config';
import 'reflect-metadata';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { demoConfiguration } from './demo/config.mjs';
import { prepareDemo } from './demo/fixture.mjs';
import { demoHttp } from './demo/http.mjs';
import { runJourney } from './demo/journey.mjs';
import { inspectNotifications } from './demo/notifications.mjs';

const require = createRequire(import.meta.url);
let fixture, app;
let stage = 'setup';
const date = new Date().toISOString();
try {
  const config = demoConfiguration();
  fixture = await prepareDemo(config.source);
  stage = 'startup';
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: fixture.runtimeUrl,
    REDIS_URL: 'redis://127.0.0.1:0',
    JWT_SECRET: randomBytes(32).toString('hex'),
    JWT_EXPIRES_IN: '15m',
    CORS_ORIGINS: 'http://localhost:3001',
    LOG_LEVEL: 'error',
    PORT: '3000',
  });
  const { NestFactory } = require('@nestjs/core');
  const { AppModule } = require('../dist/app.module.js');
  const {
    configureApplication,
  } = require('../dist/config/configure-application.js');
  app = await NestFactory.create(AppModule, {
    bodyParser: false,
    logger: false,
    abortOnError: false,
  });
  configureApplication(app);
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl();
  const steps = [];
  const http = demoHttp(base, steps);
  const readiness = (
    await http({
      name: 'Readiness with optional Redis unavailable',
      path: '/health/ready',
    })
  ).data;
  if (readiness.dependencies.database !== 'up')
    throw new Error('Demo database not ready');
  stage = 'journey';
  const appointmentId = await runJourney(http, fixture.accounts);
  stage = 'notification';
  const notification = await inspectNotifications(
    fixture,
    appointmentId,
    config.rabbitUrl,
  );
  await mkdir('.demo-output', { recursive: true });
  const report = {
    date,
    result: 'passed',
    database: fixture.name,
    runtime: {
      node: process.version,
      postgres: (await fixture.client.query('SHOW server_version')).rows[0]
        .server_version,
    },
    cache: 'PostgreSQL fallback; Redis unavailable by design',
    steps,
    notification,
  };
  await writeFile(
    '.demo-output/latest.json',
    JSON.stringify(report, null, 2) + '\n',
    { mode: 0o600 },
  );
  console.log(
    `Demo passed: ${steps.length} HTTP steps; ${notification.outboxEvents} outbox events; ${notification.demoReceipts} demo receipts.`,
  );
  console.log(
    'Sanitized report: .demo-output/latest.json. Synthetic database retained; existing data untouched.',
  );
  if (config.interactive) {
    stage = 'interactive';
    await writeFile(
      '.demo-output/session.json',
      JSON.stringify(
        {
          date,
          processId: process.pid,
          baseUrl: base,
          accounts: fixture.accounts,
        },
        null,
        2,
      ) + '\n',
      { mode: 0o600 },
    );
    console.log(
      `Interactive Swagger: ${base}/api/docs. Private login details: .demo-output/session.json. Stop with Ctrl+C.`,
    );
    await new Promise((resolve) => {
      process.once('SIGINT', resolve);
      process.once('SIGTERM', resolve);
    });
  }
} catch {
  await mkdir('.demo-output', { recursive: true });
  await writeFile(
    '.demo-output/latest.json',
    JSON.stringify(
      { date, result: 'failed', stage, errorCode: 'DEMO_FAILED' },
      null,
      2,
    ) + '\n',
    { mode: 0o600 },
  );
  console.error(
    `Backend demo failed at ${stage}; check demo configuration, database privileges, build and optional broker. Raw errors and credentials withheld.`,
  );
  process.exitCode = 1;
} finally {
  await app?.close();
  await fixture?.client.end();
}
