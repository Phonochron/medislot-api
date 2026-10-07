import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsString,
  MaxLength,
  MinLength,
  ValidateBy,
  ValidateIf,
} from 'class-validator';
import { PaginationDto } from './pagination.dto';

export const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );
export const Present = () =>
  ValidateIf((_object, value: unknown) => value !== undefined);
export const BirthDate = () =>
  ValidateBy({
    name: 'birthDate',
    validator: {
      validate(value: unknown) {
        if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
          return false;
        const date = new Date(`${value}T00:00:00Z`);
        return (
          Number.isFinite(date.getTime()) &&
          date.toISOString().slice(0, 10) === value &&
          value > '0000-12-31' &&
          value <= new Date().toISOString().slice(0, 10)
        );
      },
      defaultMessage: () =>
        'birthDate must be a valid date YYYY-MM-DD, not in the future',
    },
  });

export class EmailDto {
  @ApiProperty({
    type: String,
    required: true,
    format: 'email',
    maxLength: 254,
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email!: string;
}
export class UpdateProfileDto {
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
    format: 'date',
    description: 'YYYY-MM-DD, not in the future; null is rejected',
  })
  @Present()
  @BirthDate()
  birthDate?: string;
  @ApiProperty({ type: String, required: false, minLength: 1, maxLength: 30 })
  @Present()
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  phoneNumber?: string;
}
export class AdminUpdateUserDto extends UpdateProfileDto {
  @ApiProperty({ type: Boolean, required: false })
  @Present()
  @IsBoolean()
  isActive?: boolean;
}
export class UserListQueryDto extends PaginationDto {}
