import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  MaxLength,
  MinLength,
  ValidateBy,
  ValidateIf,
} from 'class-validator';
import { BirthDate, EmailDto, Trim } from '../../common/validation/profile.dto';

export class LoginDto extends EmailDto {
  @ApiProperty({
    type: String,
    required: true,
    format: 'password',
    writeOnly: true,
    description: 'Account password',
    minLength: 1,
    maxLength: 1024,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(1024)
  password!: string;
}
export class NewAccountDto extends EmailDto {
  @ApiProperty({
    type: String,
    required: true,
    format: 'password',
    writeOnly: true,
    description: 'Minimum 12 characters, maximum 72 UTF-8 bytes',
    minLength: 12,
  })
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
  @ApiProperty({ type: String, required: true, minLength: 1, maxLength: 200 })
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  fullName!: string;
  @ApiProperty({
    type: String,
    required: false,
    format: 'date',
    description: 'YYYY-MM-DD, not in the future; null is rejected',
  })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @BirthDate()
  birthDate?: string;
  @ApiProperty({ type: String, required: false, minLength: 1, maxLength: 30 })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  phoneNumber?: string;
}
