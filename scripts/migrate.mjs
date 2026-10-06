import 'dotenv/config';
import { spawnSync } from 'node:child_process';

const url = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
if (!url) throw new Error('MIGRATION_DATABASE_URL or DATABASE_URL is required');
const result = spawnSync(
  process.execPath,
  ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
  { stdio: 'inherit', env: { ...process.env, DATABASE_URL: url } },
);
if (result.error) throw new Error('Unable to start migration process');
process.exitCode = result.status ?? 1;
