import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsUUID } from 'class-validator';
import { Present } from '../../common/validation/profile.dto';
import { PaginationDto } from '../../common/validation/pagination.dto';
import { Timestamp } from '../../common/validation/time';
import type { ScheduleStatus } from '@prisma/client';
export class CreateScheduleDto {
  @ApiProperty({ type: String, required: false, format: 'uuid' })
  @Present()
  @IsUUID()
  doctorId?: string;
  @ApiProperty({
    type: String,
    required: true,
    format: 'date-time',
    description:
      'ISO timestamp with explicit timezone. Range endpoints must be provided together.',
  })
  @Timestamp()
  startTime!: string;
  @ApiProperty({
    type: String,
    required: true,
    format: 'date-time',
    description:
      'ISO timestamp with explicit timezone. Range endpoints must be provided together.',
  })
  @Timestamp()
  endTime!: string;
}
export class UpdateScheduleDto {
  @ApiProperty({
    type: String,
    required: false,
    format: 'date-time',
    description:
      'ISO timestamp with explicit timezone. Range endpoints must be provided together.',
  })
  @Present()
  @Timestamp()
  startTime?: string;
  @ApiProperty({
    type: String,
    required: false,
    format: 'date-time',
    description:
      'ISO timestamp with explicit timezone. Range endpoints must be provided together.',
  })
  @Present()
  @Timestamp()
  endTime?: string;
  @ApiProperty({
    type: String,
    required: false,
    enum: ['AVAILABLE', 'UNAVAILABLE'],
  })
  @Present()
  @IsIn(['AVAILABLE', 'UNAVAILABLE'])
  status?: 'AVAILABLE' | 'UNAVAILABLE';
}
export class ScheduleRangeQueryDto extends PaginationDto {
  @ApiProperty({
    type: String,
    required: false,
    format: 'date-time',
    description:
      'ISO timestamp with explicit timezone. Range endpoints must be provided together.',
  })
  @Present()
  @Timestamp()
  from?: string;
  @ApiProperty({
    type: String,
    required: false,
    format: 'date-time',
    description:
      'ISO timestamp with explicit timezone. Range endpoints must be provided together.',
  })
  @Present()
  @Timestamp()
  to?: string;
}
export class ScheduleListQueryDto extends ScheduleRangeQueryDto {
  @ApiProperty({ type: String, required: false, format: 'uuid' })
  @Present()
  @IsUUID()
  doctorId?: string;
  @ApiProperty({
    type: String,
    required: false,
    enum: ['AVAILABLE', 'BOOKED', 'UNAVAILABLE'],
  })
  @Present()
  @IsIn(['AVAILABLE', 'BOOKED', 'UNAVAILABLE'])
  status?: ScheduleStatus;
}
