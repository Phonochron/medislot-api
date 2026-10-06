import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { hash } from 'bcryptjs';

const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  throw new Error('Valid BOOTSTRAP_ADMIN_EMAIL required');
if (
  !password ||
  password.length < 12 ||
  Buffer.byteLength(password, 'utf8') > 72
)
  throw new Error(
    'BOOTSTRAP_ADMIN_PASSWORD requires 12 characters and at most 72 UTF-8 bytes',
  );
const client = new PrismaClient();
try {
  await client.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(817240)::text`;
    if (await tx.user.count({ where: { role: 'ADMIN' } }))
      throw new Error(
        'An administrator already exists; bootstrap does not modify accounts',
      );
    await tx.user.create({
      data: { email, passwordHash: await hash(password, 12), role: 'ADMIN' },
    });
  });
  console.log(
    'Bootstrap administrator created. Credential values were not logged.',
  );
} catch {
  console.error(
    'Admin bootstrap failed: verify configuration, migrations, and that no admin already exists. Existing accounts were not overwritten.',
  );
  process.exitCode = 1;
} finally {
  await client.$disconnect();
}
