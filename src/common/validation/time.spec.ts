import 'reflect-metadata';
import { describe, expect, it } from '@jest/globals';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateScheduleDto } from '../../modules/schedules/schedules.dto';
import { dateRange, futureSlot } from './time';

describe('UTC interval validation', () => {
  it.each([
    '2038-02-30T10:00:00Z',
    '2038-01-01T10:00:00',
    '2038-01-01T10:00:00+99:00',
    '2038-01-01T10:00:00.1234Z',
  ])('rejects invalid or ambiguous timestamp %s', (startTime) => {
    expect(
      validateSync(
        plainToInstance(CreateScheduleDto, {
          startTime,
          endTime: '2038-01-01T11:00:00Z',
        }),
      ).length,
    ).toBeGreaterThan(0);
  });
  it('accepts timezone offsets and millisecond precision', () => {
    expect(
      validateSync(
        plainToInstance(CreateScheduleDto, {
          startTime: '2038-01-01T10:00:00.123+07:00',
          endTime: '2038-01-01T04:00:00Z',
        }),
      ),
    ).toHaveLength(0);
  });
  it('requires paired and bounded ranges, including exactly 31 days', () => {
    expect(dateRange()).toBeUndefined();
    expect(() => dateRange('2038-01-01T00:00:00Z')).toThrow();
    expect(() =>
      dateRange('2038-02-01T00:00:00Z', '2038-01-01T00:00:00Z'),
    ).toThrow();
    expect(() =>
      dateRange('2038-01-01T00:00:00Z', '2038-02-02T00:00:00Z'),
    ).toThrow();
    expect(
      dateRange('2038-01-01T00:00:00Z', '2038-02-01T00:00:00Z'),
    ).toBeDefined();
  });
  it('rejects past/equal/invalid schedule boundaries', () => {
    expect(() => futureSlot(new Date(0), new Date(1))).toThrow();
    expect(() =>
      futureSlot(new Date('2038-01-01'), new Date('2038-01-01')),
    ).toThrow();
    expect(() => futureSlot(new Date(NaN), new Date())).toThrow();
    expect(() => dateRange('invalid', 'invalid')).toThrow();
  });
});
