import { Prisma } from '@prisma/client';
import type { AuthPrincipal } from '../../common/auth/access';

// Private appointment endpoints only. Never reuse for public directory responses.
export const appointmentSelect = {
  id: true,
  patientId: true,
  scheduleId: true,
  startTime: true,
  endTime: true,
  reason: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  patient: { select: { id: true, fullName: true } },
  schedule: {
    select: {
      id: true,
      doctorId: true,
      doctor: {
        select: {
          id: true,
          fullName: true,
          speciality: { select: { id: true, name: true } },
        },
      },
    },
  },
} satisfies Prisma.AppointmentSelect;

export function appointmentScope(
  actor: AuthPrincipal,
): Prisma.AppointmentWhereInput {
  if (actor.role === 'ADMIN') return {};
  if (actor.role === 'PATIENT') return { patient: { userId: actor.id } };
  return { schedule: { doctor: { userId: actor.id } } };
}
