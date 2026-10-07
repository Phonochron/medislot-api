import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Present, Trim } from '../../common/validation/profile.dto';
export class CreateSpecialityDto {
  @ApiProperty({ type: String, required: true, minLength: 1, maxLength: 100 })
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;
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
  description?: string | null;
}
export class UpdateSpecialityDto {
  @ApiProperty({ type: String, required: false, minLength: 1, maxLength: 100 })
  @Present()
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;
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
  description?: string | null;
}
