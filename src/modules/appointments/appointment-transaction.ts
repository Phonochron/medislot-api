import {
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthPrincipal } from '../../common/auth/access';
import { databaseConflict } from '../../infrastructure/database/database-error';
import { scheduleSelect } from '../schedules/schedule.select';
import { appointmentScope, appointmentSelect } from './appointment.select';
import { appointmentConflict } from './appointment.rules';

export async function lockAppointment(
  tx: Prisma.TransactionClient,
  actor: AuthPrincipal,
  id: string,
) {
  const visible = await tx.appointment.findFirst({
    where: { id, ...appointmentScope(actor) },
    select: { id: true },
  });
  if (!visible) throw new NotFoundException();
  await tx.$queryRaw`SELECT id FROM appointments WHERE id=${id}::uuid FOR UPDATE`;
  const row = await tx.appointment.findFirst({
    where: { id, ...appointmentScope(actor) },
    select: appointmentSelect,
  });
  if (!row) throw new NotFoundException();
  return row;
}

export async function lockSchedules(
  tx: Prisma.TransactionClient,
  ids: string[],
) {
  const distinct = [...new Set(ids)];
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM schedules WHERE id IN (${Prisma.join(distinct.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`;
  if (rows.length !== distinct.length) throw new NotFoundException();
  return tx.schedule.findMany({
    where: { id: { in: distinct } },
    select: scheduleSelect,
  });
}

export async function requireActiveParticipants(
  tx: Prisma.TransactionClient,
  patientId: string,
  doctorId: string,
) {
  const patient = await tx.patient.findUniqueOrThrow({
    where: { id: patientId },
    select: { userId: true },
  });
  const doctor = await tx.doctor.findUniqueOrThrow({
    where: { id: doctorId },
    select: { userId: true },
  });
  // SHARE blocks isActive updates. KEY SHARE would allow them. Account locks
  // follow schedule locks and are ordered by UUID, without a Patient row lock.
  const accounts = await tx.$queryRaw<{ is_active: boolean }[]>`
    SELECT is_active FROM users WHERE id IN (${patient.userId}::uuid, ${doctor.userId}::uuid) ORDER BY id FOR SHARE`;
  if (accounts.length !== 2 || accounts.some((row) => !row.is_active))
    appointmentConflict(
      'PARTICIPANT_INACTIVE',
      'Appointment participants must be active',
    );
}

export async function databaseNow(tx: Prisma.TransactionClient) {
  const rows = await tx.$queryRaw<
    { now: Date }[]
  >`SELECT clock_timestamp() AS now`;
  const now = rows[0]?.now;
  if (!now) throw new InternalServerErrorException();
  return now;
}

export function appointmentWriteId(result?: {
  id?: string;
  constraint?: string;
  sqlState?: string;
}) {
  if (result?.constraint)
    throw databaseConflict(result) ?? new InternalServerErrorException();
  if (!result?.id) throw new InternalServerErrorException();
  return result.id;
}
