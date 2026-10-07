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
export function requireReschedulable(
  status: AppointmentStatus,
  start: Date,
  now: Date,
) {
  if (status !== 'CONFIRMED')
    appointmentConflict(
      'INVALID_STATE_TRANSITION',
      'Only confirmed appointments can be rescheduled',
    );
  requireBeforeStart(start, now);
}
export function requireAttendanceTransition(
  status: AppointmentStatus,
  target: 'COMPLETED' | 'NO_SHOW',
  end: Date,
  now: Date,
) {
  if (status === target) return false;
  if (status !== 'CONFIRMED')
    appointmentConflict(
      'INVALID_STATE_TRANSITION',
      'Appointment is in a terminal state',
    );
  if (now < end)
    appointmentConflict(
      'APPOINTMENT_TIME_RESTRICTION',
      'Appointment must have ended',
    );
  return true;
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
