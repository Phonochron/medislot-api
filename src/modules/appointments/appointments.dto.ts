import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import type { AppointmentStatus } from '@prisma/client';
import { Present, Trim } from '../../common/validation/profile.dto';
import { PaginationDto } from '../../common/validation/pagination.dto';
import { Timestamp } from '../../common/validation/time';

export class CreateAppointmentDto {
  @ApiProperty({ type: String, required: true, format: 'uuid' })
  @IsUUID()
  scheduleId!: string;
  @ApiProperty({ type: String, required: false, format: 'uuid' })
  @Present()
  @IsUUID()
  patientId?: string;
  @ApiProperty({ type: String, required: false, maxLength: 500 })
  @Present()
  @Trim()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
export class CancelAppointmentDto {
  @ApiProperty({ type: String, required: true, minLength: 1, maxLength: 500 })
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;
}
export class RescheduleAppointmentDto {
  @ApiProperty({ type: String, required: true, format: 'uuid' })
  @IsUUID()
  scheduleId!: string;
}
export class UpdateAppointmentStatusDto {
  @ApiProperty({ type: String, required: true, enum: ['COMPLETED', 'NO_SHOW'] })
  @IsIn(['COMPLETED', 'NO_SHOW'])
  status!: 'COMPLETED' | 'NO_SHOW';
}
export class AppointmentQueryDto extends PaginationDto {
  @ApiProperty({
    type: String,
    required: false,
    enum: ['CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW'],
  })
  @Present()
  @IsIn(['CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW'])
  status?: AppointmentStatus;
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
export class AdminAppointmentQueryDto extends AppointmentQueryDto {
  @ApiProperty({ type: String, required: false, format: 'uuid' })
  @Present()
  @IsUUID()
  patientId?: string;
  @ApiProperty({ type: String, required: false, format: 'uuid' })
  @Present()
  @IsUUID()
  doctorId?: string;
}
