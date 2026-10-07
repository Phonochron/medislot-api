import { ApiProperty } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { NewAccountDto } from '../auth/auth.dto';
import { PaginationDto } from '../../common/validation/pagination.dto';
import { Present, Trim } from '../../common/validation/profile.dto';
import { Timestamp } from '../../common/validation/time';
export class CreateDoctorDto extends NewAccountDto {
  @ApiProperty({ type: String, required: true, minLength: 1, maxLength: 200 })
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  fullName!: string;
  @ApiProperty({ type: String, required: true, format: 'uuid' })
  @IsUUID()
  specialityId!: string;
  @ApiProperty({ type: String, required: true, minLength: 1, maxLength: 100 })
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  licenseNumber!: string;
  @ApiProperty({
    type: String,
    required: false,
    nullable: true,
    maxLength: 2000,
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  bio?: string | null;
}
export class UpdateDoctorProfileDto {
  @ApiProperty({ type: String, required: false, minLength: 1, maxLength: 200 })
  @Present()
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  fullName?: string;
  @ApiProperty({
    type: String,
    required: false,
    nullable: true,
    maxLength: 2000,
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  bio?: string | null;
}
export class AdminUpdateDoctorDto extends UpdateDoctorProfileDto {
  @ApiProperty({ type: String, required: false, format: 'uuid' })
  @Present()
  @IsUUID()
  specialityId?: string;
  @ApiProperty({ type: String, required: false, minLength: 1, maxLength: 100 })
  @Present()
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  licenseNumber?: string;
}
export class DoctorDirectoryQueryDto extends PaginationDto {
  @ApiProperty({ type: String, required: false, format: 'uuid' })
  @Present()
  @IsUUID()
  specialityId?: string;
  @ApiProperty({ type: String, required: false, minLength: 1, maxLength: 200 })
  @Present()
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;
  @ApiProperty({
    type: String,
    required: false,
    format: 'date-time',
    description:
      'ISO timestamp with explicit timezone. Range endpoints must be provided together.',
  })
  @Present()
  @Timestamp()
  availableFrom?: string;
  @ApiProperty({
    type: String,
    required: false,
    format: 'date-time',
    description:
      'ISO timestamp with explicit timezone. Range endpoints must be provided together.',
  })
  @Present()
  @Timestamp()
  availableTo?: string;
}
