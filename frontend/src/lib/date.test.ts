import { describe, expect, it } from 'vitest';
import {
  canChangeAppointment,
  dateLabel,
  dayKey,
  passwordValid,
  timeLabel,
} from './date';
describe('Patient timezone and action boundaries', () => {
  it('uses WIB rather than the browser timezone across UTC midnight', () => {
    expect(dayKey('2030-01-01T18:00:00Z')).toBe('2030-01-02');
    expect(timeLabel('2030-01-01T18:00:00Z')).toBe('01:00');
    expect(dateLabel('2030-01-01T18:00:00Z')).toContain('2 Januari 2030');
  });
  it('disables changes at the exact start boundary and for terminal states', () => {
    const start = '2030-01-01T09:00:00Z';
    const instant = Date.parse(start);
    expect(canChangeAppointment('CONFIRMED', start, instant - 1)).toBe(true);
    expect(canChangeAppointment('CONFIRMED', start, instant)).toBe(false);
    for (const status of ['CANCELLED', 'COMPLETED', 'NO_SHOW'])
      expect(canChangeAppointment(status, start, instant - 1)).toBe(false);
  });
  it('checks bcrypt byte limits for multibyte passwords', () => {
    expect(passwordValid('a'.repeat(11))).toBe(false);
    expect(passwordValid('a'.repeat(72))).toBe(true);
    expect(passwordValid('a'.repeat(73))).toBe(false);
    expect(passwordValid('🙂'.repeat(19))).toBe(false);
  });
});
