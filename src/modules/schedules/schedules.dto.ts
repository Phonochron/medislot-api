import { IsIn, IsUUID } from 'class-validator';
import { Present } from '../../common/validation/profile.dto';
import { PaginationDto } from '../../common/validation/pagination.dto';
import { Timestamp } from '../../common/validation/time';
import type { ScheduleStatus } from '@prisma/client';
export class CreateScheduleDto {
  @Present() @IsUUID() doctorId?: string;
  @Timestamp() startTime!: string;
  @Timestamp() endTime!: string;
}
export class UpdateScheduleDto {
  @Present() @Timestamp() startTime?: string;
  @Present() @Timestamp() endTime?: string;
  @Present() @IsIn(['AVAILABLE', 'UNAVAILABLE']) status?:
    | 'AVAILABLE'
    | 'UNAVAILABLE';
}
export class ScheduleRangeQueryDto extends PaginationDto {
  @Present() @Timestamp() from?: string;
  @Present() @Timestamp() to?: string;
}
export class ScheduleListQueryDto extends ScheduleRangeQueryDto {
  @Present() @IsUUID() doctorId?: string;
  @Present()
  @IsIn(['AVAILABLE', 'BOOKED', 'UNAVAILABLE'])
  status?: ScheduleStatus;
}
