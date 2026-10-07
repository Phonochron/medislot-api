import { mkdir, writeFile } from 'node:fs/promises';
import { hostedSetupConfiguration } from './deployment/configuration.mjs';

try {
  const { runtimeUrl } = hostedSetupConfiguration(process.env);
  const runtime = new URL(runtimeUrl);
  runtime.searchParams.set('connection_limit', '3');
  await mkdir('.demo-output', { recursive: true });
  await writeFile(
    '.demo-output/render-runtime.env',
    `DATABASE_URL=${runtime.toString()}\n`,
    { flag: 'wx', mode: 0o600 },
  );
  console.log(
    'Runtime-only URL saved privately in .demo-output/render-runtime.env.',
  );
} catch {
  console.error(
    'Unable to export runtime URL; check setup configuration and existing output. No credentials logged.',
  );
  process.exitCode = 1;
}
