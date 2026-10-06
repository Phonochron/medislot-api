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
  @Trim() @IsString() @MinLength(1) @MaxLength(200) fullName!: string;
  @IsUUID() specialityId!: string;
  @Trim() @IsString() @MinLength(1) @MaxLength(100) licenseNumber!: string;
  @IsOptional() @Trim() @IsString() @MaxLength(2000) bio?: string | null;
}
export class UpdateDoctorProfileDto {
  @Present()
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  fullName?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(2000) bio?: string | null;
}
export class AdminUpdateDoctorDto extends UpdateDoctorProfileDto {
  @Present() @IsUUID() specialityId?: string;
  @Present()
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  licenseNumber?: string;
}
export class DoctorDirectoryQueryDto extends PaginationDto {
  @Present() @IsUUID() specialityId?: string;
  @Present() @Trim() @IsString() @MinLength(1) @MaxLength(200) name?: string;
  @Present() @Timestamp() availableFrom?: string;
  @Present() @Timestamp() availableTo?: string;
}
