import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { hash } from 'bcryptjs';
import { randomBytes } from 'node:crypto';

if (
  process.env.NODE_ENV === 'production' ||
  process.env.ALLOW_DEMO_SEED !== 'true'
)
  throw new Error(
    'Demo seed requires non-production environment and ALLOW_DEMO_SEED=true',
  );
const client = new PrismaClient();
try {
  await client.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(817241)::text`;
    const speciality = await tx.speciality.upsert({
      where: { name: 'Demo General Practice' },
      update: {},
      create: {
        name: 'Demo General Practice',
        description: 'Synthetic portfolio data',
      },
    });
    for (const role of ['DOCTOR', 'PATIENT']) {
      const email = `${role.toLowerCase()}.demo@example.invalid`;
      if (await tx.user.findUnique({ where: { email } })) continue;
      const user = await tx.user.create({
        data: {
          email,
          role,
          passwordHash: await hash(randomBytes(32).toString('hex'), 12),
        },
      });
      if (role === 'DOCTOR')
        await tx.doctor.create({
          data: {
            userId: user.id,
            fullName: 'Synthetic Doctor',
            specialityId: speciality.id,
            licenseNumber: 'DEMO-NOT-A-REAL-LICENSE',
          },
        });
      else
        await tx.patient.create({
          data: { userId: user.id, fullName: 'Synthetic Patient' },
        });
    }
  });
  console.log(
    'Synthetic demo profiles seeded; no reusable login passwords created.',
  );
} catch {
  console.error(
    'Synthetic demo seed failed; verify configuration and migrations. No credential or database error details were logged.',
  );
  process.exitCode = 1;
} finally {
  await client.$disconnect();
}
