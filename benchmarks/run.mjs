import 'dotenv/config';
import 'reflect-metadata';
import { createRequire } from 'node:module';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import os from 'node:os';
import { randomBytes } from 'node:crypto';
import { hash } from 'bcryptjs';
import { prepareFixture } from './scenarios/fixture.mjs';
import { summarize } from './scenarios/metrics.mjs';

const require = createRequire(import.meta.url);
const smoke = process.env.BENCHMARK_PROFILE === 'smoke';
const clients = smoke ? 2 : 20,
  warmupMs = smoke ? 1000 : 30000,
  measurementMs = smoke ? 3000 : 120000;
const fixture = await prepareFixture();
let app;
try {
  const secret = randomBytes(32).toString('hex');
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: fixture.runtimeUrl,
    REDIS_URL: process.env.BENCHMARK_REDIS_URL ?? 'redis://127.0.0.1:0',
    JWT_SECRET: secret,
    JWT_EXPIRES_IN: '15m',
    CORS_ORIGINS: 'http://localhost:3001',
    LOG_LEVEL: 'error',
  });
  const { Test } = require('@nestjs/testing');
  const { ThrottlerGuard } = require('@nestjs/throttler');
  const { JwtService } = require('@nestjs/jwt');
  const { AppModule } = require('../dist/app.module.js');
  const {
    configureApplication,
  } = require('../dist/config/configure-application.js');
  // Rate limiter override is isolated to this synthetic test process, never production.
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ThrottlerGuard)
    .useValue({ canActivate: () => true })
    .compile();
  app = module.createNestApplication({ bodyParser: false });
  configureApplication(app);
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl();
  const jwt = new JwtService({ secret });
  const tokens = fixture.patients.map((patient) =>
    jwt.sign(
      {},
      {
        subject: patient.user_id,
        issuer: 'medislot-api',
        audience: 'medislot-api',
        algorithm: 'HS256',
        expiresIn: 3600,
      },
    ),
  );
  const report = {
    date: new Date().toISOString(),
    profile: smoke ? 'smoke' : 'reference',
    dataset: { doctors: 100, slots: 3000, appointmentHistory: 1000 },
    clients,
    warmupSeconds: warmupMs / 1000,
    measurementSeconds: measurementMs / 1000,
    hardware: {
      os: os.platform(),
      release: os.release(),
      cpu: os.cpus()[0]?.model,
      logicalCpus: os.cpus().length,
      totalMemoryGiB: os.totalmem() / 1024 ** 3,
    },
    runtime: {
      node: process.version,
      postgres: (await fixture.client.query('SHOW server_version')).rows[0]
        .server_version,
      dependencies: JSON.parse(await readFile('package.json', 'utf8'))
        .dependencies,
    },
    database: fixture.name,
    rateLimiter: 'disabled only in benchmark test application',
    cache: process.env.BENCHMARK_REDIS_URL
      ? 'Redis enabled; metadata warmed during warmup'
      : 'Redis unavailable; PostgreSQL fallback; no warm Redis claim',
    scenarios: [],
  };
  const http = async (path, options = {}) => {
    const response = await fetch(`${base}/api/v1${path}`, {
      ...options,
      signal: AbortSignal.timeout(10000),
    });
    await response.arrayBuffer();
    return response.status;
  };
  const json = (body, token) => ({
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  let cleanupErrors = 0;
  const slotPools = Array.from({ length: clients }, (_, worker) =>
    fixture.slots.filter((_, index) => index % clients === worker),
  );
  const booking = async (worker, iteration) => {
    const pool = slotPools[worker];
    const slot = pool[iteration % pool.length];
    const start = performance.now();
    const response = await fetch(`${base}/api/v1/appointments`, {
      ...json({ scheduleId: slot }, tokens[worker]),
      signal: AbortSignal.timeout(10000),
    });
    const body = await response.json();
    const elapsed = performance.now() - start;
    if (response.status === 201) {
      const status = await http(`/appointments/${body.data.id}/cancellation`, {
        ...json({ reason: 'Synthetic benchmark cleanup' }, tokens[worker]),
        method: 'PATCH',
      });
      if (status !== 200) cleanupErrors++;
    }
    return { status: response.status, elapsed };
  };
  const scenarios = [
    {
      name: 'doctor-directory',
      targetP95Ms: 300,
      request: () => http('/doctors'),
    },
    {
      name: 'doctor-schedules',
      targetP95Ms: 300,
      request: (worker, iteration) =>
        http(
          `/doctors/${fixture.doctors[(worker + iteration) % 100]}/schedules`,
        ),
    },
    { name: 'appointment-booking', targetP95Ms: 500, request: booking },
  ];
  for (const scenario of scenarios) {
    const measure = async (duration, record) => {
      const latencies = [],
        statuses = {};
      const started = performance.now(),
        deadline = started + duration;
      await Promise.all(
        Array.from({ length: clients }, async (_, worker) => {
          let iteration = 0;
          while (performance.now() < deadline) {
            const start = performance.now();
            let status = 0,
              elapsed;
            try {
              const result = await scenario.request(worker, iteration++);
              if (typeof result === 'number') status = result;
              else {
                status = result.status;
                elapsed = result.elapsed;
              }
            } catch {
              status = 0;
            }
            if (record) {
              latencies.push(elapsed ?? performance.now() - start);
              statuses[status] = (statuses[status] ?? 0) + 1;
            }
          }
        }),
      );
      return summarize(
        latencies,
        statuses,
        (performance.now() - started) / 1000,
      );
    };
    console.log(
      JSON.stringify({
        event: 'benchmark_started',
        scenario: scenario.name,
        profile: report.profile,
      }),
    );
    await measure(warmupMs, false);
    const result = await measure(measurementMs, true);
    report.scenarios.push({
      name: scenario.name,
      targetP95Ms: scenario.targetP95Ms,
      ...result,
      targetMet:
        result.p95Ms !== null &&
        result.p95Ms < scenario.targetP95Ms &&
        result.errorRate === 0,
    });
    console.log(
      JSON.stringify({
        event: 'benchmark_finished',
        ...report.scenarios.at(-1),
      }),
    );
  }
  report.cleanupErrors = cleanupErrors;
  report.consistency = (
    await fixture.client.query(
      "SELECT (SELECT count(*)::int FROM appointments WHERE status='CONFIRMED') AS confirmed_appointments,(SELECT count(*)::int FROM schedules WHERE status='BOOKED' AND end_time>clock_timestamp()) AS future_booked_slots,(SELECT count(*)::int FROM (SELECT schedule_id FROM appointments WHERE status='CONFIRMED' GROUP BY schedule_id HAVING count(*)>1)d) AS duplicate_active_slots",
    )
  ).rows[0];
  report.finalAppointmentCount = (
    await fixture.client.query(
      'SELECT count(*)::int AS count FROM appointments',
    )
  ).rows[0].count;
  report.notes = [
    'Booking cycles through disjoint slots per worker; successful booking is cancelled before next request. Cancellation adds database work but its latency is excluded from booking samples.',
    'History grows during warmup/measurement; reference dataset counts describe initial state.',
    'Warmup warms connections/database; disk cache was not forcibly cleared.',
    'No production SLA or throughput saturation claim; benchmark API and load generator share one process.',
  ];
  const start = performance.now();
  await hash('synthetic-benchmark-password', 12);
  report.bcrypt12SingleHashMs = performance.now() - start;
  await mkdir('benchmarks/reports', { recursive: true });
  const file = `benchmarks/reports/${report.date.replaceAll(':', '-')}-${report.profile}.json`;
  await writeFile(file, JSON.stringify(report, null, 2) + '\n');
  console.log(
    JSON.stringify({ event: 'benchmark_report', file, cleanupErrors }),
  );
  if (
    Object.values(report.consistency).some((count) => count !== 0) ||
    cleanupErrors ||
    report.scenarios.some((scenario) => scenario.errorRate > 0)
  )
    process.exitCode = 1;
} finally {
  await app?.close();
  await fixture.client.end();
}
