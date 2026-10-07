import { describe, expect, it } from '@jest/globals';
import {
  requireBeforeStart,
  requireCancellable,
  requireReschedulable,
  requireAttendanceTransition,
} from './appointment.rules';

const start = new Date('2035-01-01T10:00:00.000Z');
describe('Appointment cancellation rules', () => {
  it('allows cancellation one millisecond before start', () => {
    expect(
      requireCancellable('CONFIRMED', start, new Date(start.getTime() - 1)),
    ).toBe(true);
  });
  it.each([0, 1])('rejects the cutoff and later (%i ms)', (offset) => {
    expect(() =>
      requireBeforeStart(start, new Date(start.getTime() + offset)),
    ).toThrow(
      expect.objectContaining({
        response: expect.objectContaining({
          code: 'APPOINTMENT_TIME_RESTRICTION',
        }),
      }),
    );
  });
  it('repeating cancellation stays idempotent after the cutoff', () => {
    expect(
      requireCancellable('CANCELLED', start, new Date(start.getTime() + 1)),
    ).toBe(false);
  });
  it.each(['COMPLETED', 'NO_SHOW'] as const)(
    'rejects cancellation from %s',
    (status) => {
      expect(() =>
        requireCancellable(status, start, new Date(start.getTime() - 1)),
      ).toThrow(
        expect.objectContaining({
          response: expect.objectContaining({
            code: 'INVALID_STATE_TRANSITION',
          }),
        }),
      );
    },
  );
});
describe('Reschedule and attendance lifecycle', () => {
  it.each(['CANCELLED', 'COMPLETED', 'NO_SHOW'] as const)(
    'rejects reschedule of %s',
    (status) => {
      expect(() =>
        requireReschedulable(status, start, new Date(start.getTime() - 1)),
      ).toThrow(
        expect.objectContaining({
          response: expect.objectContaining({
            code: 'INVALID_STATE_TRANSITION',
          }),
        }),
      );
    },
  );
  it('accepts future reschedule and rejects its exact cutoff', () => {
    expect(() =>
      requireReschedulable('CONFIRMED', start, new Date(start.getTime() - 1)),
    ).not.toThrow();
    expect(() => requireReschedulable('CONFIRMED', start, start)).toThrow();
  });
  it.each(['COMPLETED', 'NO_SHOW'] as const)(
    'allows %s at endTime, rejecting one millisecond earlier',
    (target) => {
      expect(
        requireAttendanceTransition('CONFIRMED', target, start, start),
      ).toBe(true);
      expect(() =>
        requireAttendanceTransition(
          'CONFIRMED',
          target,
          start,
          new Date(start.getTime() - 1),
        ),
      ).toThrow(
        expect.objectContaining({
          response: expect.objectContaining({
            code: 'APPOINTMENT_TIME_RESTRICTION',
          }),
        }),
      );
      expect(requireAttendanceTransition(target, target, start, start)).toBe(
        false,
      );
    },
  );
  it.each(['CANCELLED', 'COMPLETED', 'NO_SHOW'] as const)(
    'rejects terminal %s to a different state',
    (status) => {
      const target = status === 'COMPLETED' ? 'NO_SHOW' : 'COMPLETED';
      expect(() =>
        requireAttendanceTransition(status, target, start, start),
      ).toThrow();
    },
  );
});
