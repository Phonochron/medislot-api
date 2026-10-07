import pg from 'pg';
import { setTimeout as delay } from 'node:timers/promises';
import { configuration } from './config.mjs';
import { Broker } from './broker.mjs';
import { Store } from './store.mjs';
import { publishNext, deliverNext } from './workers.mjs';

const mode = process.argv[2];
if (!['publisher', 'consumer'].includes(mode))
  throw new Error('Expected publisher or consumer mode');
const config = configuration();
const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  max: 3,
  connectionTimeoutMillis: 5000,
  statement_timeout: 10000,
});
pool.on('error', () => {});
const store = new Store(pool, config.maxAttempts, config.leaseMs);
const broker = new Broker(config);
let stopping = false;
for (const signal of ['SIGTERM', 'SIGINT'])
  process.on(signal, () => {
    stopping = true;
  });
console.log(
  JSON.stringify({ component: mode, status: 'starting', provider: 'demo' }),
);
try {
  while (!stopping) {
    try {
      if (!broker.channel) {
        await broker.close();
        await broker.connect();
        if (mode === 'consumer') await broker.consume(store);
      }
      const worked =
        mode === 'publisher'
          ? await publishNext(store, broker)
          : await deliverNext(store, {
              deliver: (row) => store.demoDeliver(row),
            });
      await store.deadLetters(
        broker,
        mode === 'consumer' ? 'notification_inbox' : 'notification_outbox',
      );
      if (!worked) await delay(config.pollMs);
    } catch {
      // No raw errors, connection strings, credentials, event bodies, or recipients.
      console.warn(
        JSON.stringify({ component: mode, code: 'DEPENDENCY_UNAVAILABLE' }),
      );
      await broker.close();
      await delay(1000);
    }
  }
} finally {
  await broker.close();
  await pool.end();
}
