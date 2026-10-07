import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';

const path = '.demo-output/render-neon.env';
const secret = () => randomBytes(24).toString('hex');
const content = [
  '# Private local setup only. Replace the owner URL with the DIRECT Neon URL for medislot_demo.',
  '# Do not upload this file or owner/bootstrap credentials to Render.',
  'ALLOW_HOSTED_DEMO_SETUP=true',
  'MIGRATION_DATABASE_URL=replace-with-private-direct-neon-url',
  'DB_RUNTIME_ROLE=medislot_demo_app',
  `DB_RUNTIME_PASSWORD=${secret()}`,
  'DB_PUBLISHER_ROLE=medislot_demo_publisher',
  `DB_PUBLISHER_PASSWORD=${secret()}`,
  'BOOTSTRAP_ADMIN_EMAIL=admin.demo@example.invalid',
  `BOOTSTRAP_ADMIN_PASSWORD=${secret()}`,
  '',
].join('\n');
try {
  await mkdir('.demo-output', { recursive: true });
  await writeFile(path, content, { flag: 'wx', mode: 0o600 });
  console.log(
    `Private Neon setup file prepared: ${path}. Existing files are never overwritten.`,
  );
} catch (error) {
  console.error(
    error.code === 'EEXIST'
      ? 'Private setup file already exists; reuse it without rotating credentials.'
      : 'Unable to write private setup file.',
  );
  process.exitCode = 1;
}
