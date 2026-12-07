import { readFile } from 'node:fs/promises';
import { verifyDeployment } from './deployment/verify.mjs';
import { deploymentVerificationOptions } from './deployment/configuration.mjs';

try {
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  const report = await verifyDeployment(
    process.env.DEMO_BASE_URL,
    version,
    fetch,
    deploymentVerificationOptions(process.env),
  );
  console.log(JSON.stringify(report, null, 2));
} catch {
  console.error(
    'Deployment verification failed; check URL, health, Redis, Swagger version, next-appointment endpoint and access control. Raw responses withheld.',
  );
  process.exitCode = 1;
}
