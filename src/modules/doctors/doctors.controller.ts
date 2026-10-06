import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  CurrentUser,
  Public,
  Roles,
  type AuthPrincipal,
} from '../../common/auth/access';
import { DoctorsService } from './doctors.service';
import {
  AdminUpdateDoctorDto,
  CreateDoctorDto,
  DoctorDirectoryQueryDto,
  UpdateDoctorProfileDto,
} from './doctors.dto';
@Controller('doctors')
export class DoctorsController {
  constructor(private readonly doctors: DoctorsService) {}
  @Roles('DOCTOR') @Get('me') me(@CurrentUser() user: AuthPrincipal) {
    return this.doctors.own(user.id);
  }
  @Roles('DOCTOR') @Patch('me') updateMe(
    @CurrentUser() user: AuthPrincipal,
    @Body() input: UpdateDoctorProfileDto,
  ) {
    return this.doctors.updateOwn(user.id, input);
  }
  @Public() @Get() list(@Query() query: DoctorDirectoryQueryDto) {
    return this.doctors.list(query);
  }
  @Public() @Get(':id') detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.doctors.publicDetail(id);
  }
  @Roles('ADMIN') @Post() create(@Body() input: CreateDoctorDto) {
    return this.doctors.create(input);
  }
  @Roles('ADMIN') @Patch(':id') update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: AdminUpdateDoctorDto,
  ) {
    return this.doctors.update(id, input);
  }
}
