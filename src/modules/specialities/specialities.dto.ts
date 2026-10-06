import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Present, Trim } from '../../common/validation/profile.dto';
export class CreateSpecialityDto {
  @Trim() @IsString() @MinLength(1) @MaxLength(100) name!: string;
  @IsOptional() @Trim() @IsString() @MaxLength(2000) description?:
    | string
    | null;
}
export class UpdateSpecialityDto {
  @Present() @Trim() @IsString() @MinLength(1) @MaxLength(100) name?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(2000) description?:
    | string
    | null;
}
