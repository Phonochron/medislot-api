import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateBy,
  ValidateIf,
} from 'class-validator';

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
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email!: string;
}
export class UpdateProfileDto {
  @Present()
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  fullName?: string;
  @Present() @BirthDate() birthDate?: string;
  @Present()
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  phoneNumber?: string;
}
export class AdminUpdateUserDto extends UpdateProfileDto {
  @Present() @IsBoolean() isActive?: boolean;
}
export class UserListQueryDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(100000) page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
}
