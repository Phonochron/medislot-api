import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const secret = randomBytes(48).toString('hex');
const password = randomBytes(24).toString('hex');
const runtimePassword = randomBytes(24).toString('hex');
const example = await readFile(
  new URL('../.env.example', import.meta.url),
  'utf8',
);
const content = example
  .replace('replace-with-a-random-secret-of-at-least-32-characters', secret)
  .replaceAll('local-development-only', password)
  .replaceAll('replace-with-a-random-runtime-password', runtimePassword);
try {
  await writeFile(new URL('../.env', import.meta.url), content, {
    flag: 'wx',
    mode: 0o600,
  });
  console.log(
    'Created .env with random local credentials. Keep this file private.',
  );
} catch (error) {
  if (error.code === 'EEXIST') {
    console.error('.env already exists; preserved without changes.');
    process.exitCode = 1;
  } else {
    throw error;
  }
}
