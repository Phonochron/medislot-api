import { describe, expect, it } from '@jest/globals';
import { requireBeforeStart, requireCancellable } from './appointment.rules';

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
