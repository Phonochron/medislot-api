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
    const doctor = await tx.doctor.findFirst({
      where: {
        licenseNumber: 'DEMO-NOT-A-REAL-LICENSE',
        user: { email: 'doctor.demo@example.invalid', isActive: true },
      },
      select: { id: true },
    });
    if (!doctor) throw new Error('Synthetic demo doctor is unavailable');
    const tomorrow = new Date(Date.now() + 7 * 60 * 60 * 1000);
    tomorrow.setUTCHours(0, 0, 0, 0);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    for (let day = 0; day < 14; day++) {
      for (const hour of [3, 4, 7, 8]) {
        const startTime = new Date(tomorrow);
        startTime.setUTCDate(startTime.getUTCDate() + day);
        startTime.setUTCHours(hour);
        const endTime = new Date(startTime.getTime() + 30 * 60 * 1000);
        const existing = await tx.schedule.findFirst({
          where: {
            doctorId: doctor.id,
            startTime: { lt: endTime },
            endTime: { gt: startTime },
          },
          select: { id: true },
        });
        if (!existing)
          await tx.schedule.create({
            data: { doctorId: doctor.id, startTime, endTime },
          });
      }
    }
  });
  console.log(
    'Synthetic demo profiles and future schedules seeded; no reusable login passwords created.',
  );
} catch {
  console.error(
    'Synthetic demo seed failed; verify configuration and migrations. No credential or database error details were logged.',
  );
  process.exitCode = 1;
} finally {
  await client.$disconnect();
}
