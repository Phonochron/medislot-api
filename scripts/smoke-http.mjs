import { spawn } from 'node:child_process';
import 'dotenv/config';

const port = 3107;
const child = spawn(process.execPath, ['dist/main.js'], {
  env: { ...process.env, PORT: String(port), LOG_LEVEL: 'error' },
  stdio: 'ignore',
});
try {
  let live;
  for (let attempt = 0; attempt < 40; attempt++) {
    if (child.exitCode !== null) throw new Error('API exited during startup');
    try {
      live = await fetch(`http://localhost:${port}/api/v1/health/live`);
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  if (!live?.ok) throw new Error('Liveness check failed');
  const ready = await fetch(`http://localhost:${port}/api/v1/health/ready`, {
    signal: AbortSignal.timeout(10_000),
  });
  if (![200, 503].includes(ready.status))
    throw new Error('Unexpected readiness status');
  console.log(
    JSON.stringify({
      live: live.status,
      ready: ready.status,
      readiness: await ready.json(),
    }),
  );
} finally {
  child.kill();
}
