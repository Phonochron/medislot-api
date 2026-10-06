import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { parse } from 'dotenv';

const path = new URL('../.env', import.meta.url);
const contents = await readFile(path, 'utf8');
const values = parse(contents);
const password = values.DB_RUNTIME_PASSWORD ?? randomBytes(24).toString('hex');
if (!/^[A-Za-z0-9_-]{24,}$/.test(password) || password.startsWith('replace-'))
  throw new Error('Existing runtime password is not a valid URL-safe secret');
const owner = values.MIGRATION_DATABASE_URL ?? values.DATABASE_URL;
if (!owner) throw new Error('DATABASE_URL required');
const runtime = new URL(owner);
if (!values.MIGRATION_DATABASE_URL && runtime.username === 'medislot_app')
  throw new Error(
    'Set MIGRATION_DATABASE_URL explicitly before upgrading role separation',
  );
runtime.username = 'medislot_app';
runtime.password = password;
let updated = contents.replace(
  /^DATABASE_URL=.*$/m,
  `DATABASE_URL=${runtime.toString()}`,
);
if (!values.DB_RUNTIME_PASSWORD)
  updated += `\nDB_RUNTIME_PASSWORD=${password}\n`;
if (!values.MIGRATION_DATABASE_URL)
  updated += `\nMIGRATION_DATABASE_URL=${owner}\n`;
await writeFile(path, updated, { mode: 0o600 });
console.log(
  'Configured separate runtime/migration URLs; existing credential values preserved.',
);
