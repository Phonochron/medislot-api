import { Body, Controller, Get, Patch } from '@nestjs/common';
import {
  CurrentUser,
  Roles,
  type AuthPrincipal,
} from '../../common/auth/access';
import { UpdateProfileDto } from '../../common/validation/profile.dto';
import { PatientsService } from './patients.service';
@Roles('PATIENT')
@Controller('patients')
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}
  @Get('me') me(@CurrentUser() user: AuthPrincipal) {
    return this.patients.own(user.id);
  }
  @Patch('me') updateMe(
    @CurrentUser() user: AuthPrincipal,
    @Body() input: UpdateProfileDto,
  ) {
    return this.patients.updateOwn(user, input);
  }
}
