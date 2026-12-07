import { describe, expect, it } from 'vitest';
import { groupSchedulesByDay, scheduleDayRange } from './schedule-groups';
import type { Schedule } from '../../api/types';

const slot = (id: string, time: string): Schedule => ({
  id,
  doctorId: 'doctor-demo',
  startTime: time,
  endTime: new Date(Date.parse(time) + 1800000).toISOString(),
  status: 'AVAILABLE',
});
describe('schedule days in WIB', () => {
  it('sorts slots and groups by WIB date across UTC midnight without mutating input', () => {
    const input = [
      slot('later', '2030-01-02T02:00:00Z'),
      slot('earlier', '2030-01-01T18:00:00Z'),
      slot('previous', '2030-01-01T10:00:00Z'),
    ];
    expect(
      groupSchedulesByDay(input).map((group) => [
        group.day,
        group.slots.map((item) => item.id),
      ]),
    ).toEqual([
      ['2030-01-01', ['previous']],
      ['2030-01-02', ['earlier', 'later']],
    ]);
    expect(input[0]?.id).toBe('later');
  });
  it('builds a complete WIB date range and omits it when no date is selected', () => {
    expect(scheduleDayRange('2030-01-02')).toEqual({
      from: '2030-01-01T17:00:00.000Z',
      to: '2030-01-02T17:00:00.000Z',
    });
    expect(scheduleDayRange('')).toEqual({});
  });
});
