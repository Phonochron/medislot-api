import { ApiTags } from '@nestjs/swagger';
import { ApiEndpoint } from '../../common/openapi/api-endpoint';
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
@ApiTags('doctors')
@Controller('doctors')
export class DoctorsController {
  constructor(private readonly doctors: DoctorsService) {}
  @ApiEndpoint('Read own doctor profile', 'DoctorPrivate', {
    status: 200,
    paginated: false,
  })
  @Roles('DOCTOR')
  @Get('me')
  me(@CurrentUser() user: AuthPrincipal) {
    return this.doctors.own(user.id);
  }
  @ApiEndpoint('Update own doctor profile', 'DoctorPrivate', {
    status: 200,
    paginated: false,
  })
  @Roles('DOCTOR')
  @Patch('me')
  updateMe(
    @CurrentUser() user: AuthPrincipal,
    @Body() input: UpdateDoctorProfileDto,
  ) {
    return this.doctors.updateOwn(user.id, input);
  }
  @ApiEndpoint('Search active doctors', 'DoctorPublic', {
    status: 200,
    paginated: true,
  })
  @Public()
  @Get()
  list(@Query() query: DoctorDirectoryQueryDto) {
    return this.doctors.list(query);
  }
  @ApiEndpoint('Read active doctor public metadata', 'DoctorPublic', {
    status: 200,
    paginated: false,
  })
  @Public()
  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.doctors.publicDetail(id);
  }
  @ApiEndpoint('Provision doctor (admin)', 'DoctorPrivate', {
    status: 201,
    paginated: false,
  })
  @Roles('ADMIN')
  @Post()
  create(@Body() input: CreateDoctorDto) {
    return this.doctors.create(input);
  }
  @ApiEndpoint('Update doctor (admin)', 'DoctorPrivate', {
    status: 200,
    paginated: false,
  })
  @Roles('ADMIN')
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: AdminUpdateDoctorDto,
  ) {
    return this.doctors.update(id, input);
  }
}
