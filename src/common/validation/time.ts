import {
  BadRequestException,
  ConflictException,
  applyDecorators,
} from '@nestjs/common';
import { IsISO8601, Matches, ValidateBy } from 'class-validator';
export const Timestamp = () =>
  applyDecorators(
    IsISO8601({ strict: true, strictSeparator: true }),
    Matches(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/,
    ),
    ValidateBy({
      name: 'timestampInstant',
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' &&
          Number.isFinite(new Date(value).getTime()),
        defaultMessage: () => 'timestamp must identify a valid instant',
      },
    }),
  );
export function dateRange(from?: string, to?: string, future = false) {
  if (from === undefined && to === undefined) return undefined;
  if (from === undefined || to === undefined)
    throw new BadRequestException(['Both range boundaries are required']);
  const start = new Date(from),
    end = new Date(to);
  if (
    !Number.isFinite(start.getTime()) ||
    !Number.isFinite(end.getTime()) ||
    start >= end ||
    end.getTime() - start.getTime() > 31 * 86400000 ||
    (future && start.getTime() <= Date.now())
  )
    throw new BadRequestException([
      'Range must be positive, at most 31 days, and future for availability',
    ]);
  return { start, end };
}
export function futureSlot(start: Date, end: Date) {
  if (
    !Number.isFinite(start.getTime()) ||
    !Number.isFinite(end.getTime()) ||
    start >= end
  )
    throw new BadRequestException(['startTime must be before endTime']);
  if (start.getTime() <= Date.now())
    throw new ConflictException({
      code: 'APPOINTMENT_TIME_RESTRICTION',
      message: 'Schedule must not have started',
    });
}
