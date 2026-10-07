import { ApiTags } from '@nestjs/swagger';
import { ApiEndpoint } from '../../common/openapi/api-endpoint';
import { Body, Controller, Get, Patch } from '@nestjs/common';
import {
  CurrentUser,
  Roles,
  type AuthPrincipal,
} from '../../common/auth/access';
import { UpdateProfileDto } from '../../common/validation/profile.dto';
import { PatientsService } from './patients.service';
@Roles('PATIENT')
@ApiTags('patients')
@Controller('patients')
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}
  @ApiEndpoint('Read own patient profile', 'Patient', {
    status: 200,
    paginated: false,
  })
  @Get('me')
  me(@CurrentUser() user: AuthPrincipal) {
    return this.patients.own(user.id);
  }
  @ApiEndpoint('Update own patient profile', 'Patient', {
    status: 200,
    paginated: false,
  })
  @Patch('me')
  updateMe(
    @CurrentUser() user: AuthPrincipal,
    @Body() input: UpdateProfileDto,
  ) {
    return this.patients.updateOwn(user, input);
  }
}
