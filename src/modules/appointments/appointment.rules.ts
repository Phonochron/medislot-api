import { ConflictException } from '@nestjs/common';
import type { AppointmentStatus } from '@prisma/client';

export function appointmentConflict(code: string, message: string): never {
  throw new ConflictException({ code, message });
}
export function requireBeforeStart(start: Date, now: Date) {
  if (start <= now)
    appointmentConflict(
      'APPOINTMENT_TIME_RESTRICTION',
      'Appointment must not have started',
    );
}
export function requireCancellable(
  status: AppointmentStatus,
  start: Date,
  now: Date,
) {
  // Repeating a completed cancellation is harmless, including after its cutoff.
  if (status === 'CANCELLED') return false;
  if (status !== 'CONFIRMED')
    appointmentConflict(
      'INVALID_STATE_TRANSITION',
      'Only confirmed appointments can be cancelled',
    );
  requireBeforeStart(start, now);
  return true;
}
