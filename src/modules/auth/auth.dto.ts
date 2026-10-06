import {
  IsString,
  MaxLength,
  MinLength,
  ValidateBy,
  ValidateIf,
} from 'class-validator';
import { BirthDate, EmailDto, Trim } from '../../common/validation/profile.dto';

export class LoginDto extends EmailDto {
  @IsString() @MinLength(1) @MaxLength(1024) password!: string;
}
export class NewAccountDto extends EmailDto {
  @IsString()
  @MinLength(12)
  @ValidateBy({
    name: 'passwordBytes',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'string' && Buffer.byteLength(value, 'utf8') <= 72,
      defaultMessage: () => 'password must not exceed 72 UTF-8 bytes',
    },
  })
  password!: string;
}
export class RegisterDto extends NewAccountDto {
  @Trim() @IsString() @MinLength(1) @MaxLength(200) fullName!: string;
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @BirthDate()
  birthDate?: string;
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  phoneNumber?: string;
}
