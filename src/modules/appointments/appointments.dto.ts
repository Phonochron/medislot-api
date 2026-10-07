import { IsIn, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import type { AppointmentStatus } from '@prisma/client';
import { Present, Trim } from '../../common/validation/profile.dto';
import { PaginationDto } from '../../common/validation/pagination.dto';
import { Timestamp } from '../../common/validation/time';

export class CreateAppointmentDto {
  @IsUUID() scheduleId!: string;
  @Present() @IsUUID() patientId?: string;
  @Present() @Trim() @IsString() @MaxLength(500) reason?: string;
}
export class CancelAppointmentDto {
  @Trim() @IsString() @MinLength(1) @MaxLength(500) reason!: string;
}
export class RescheduleAppointmentDto {
  @IsUUID() scheduleId!: string;
}
export class UpdateAppointmentStatusDto {
  @IsIn(['COMPLETED', 'NO_SHOW']) status!: 'COMPLETED' | 'NO_SHOW';
}
export class AppointmentQueryDto extends PaginationDto {
  @Present()
  @IsIn(['CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW'])
  status?: AppointmentStatus;
  @Present() @Timestamp() from?: string;
  @Present() @Timestamp() to?: string;
}
export class AdminAppointmentQueryDto extends AppointmentQueryDto {
  @Present() @IsUUID() patientId?: string;
  @Present() @IsUUID() doctorId?: string;
}
