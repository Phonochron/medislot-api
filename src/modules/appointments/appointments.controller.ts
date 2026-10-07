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
  Roles,
  type AuthPrincipal,
} from '../../common/auth/access';
import { AppointmentsService } from './appointments.service';
import { AppointmentsQueries } from './appointments.queries';
import {
  CreateAppointmentDto,
  CancelAppointmentDto,
  AppointmentQueryDto,
  AdminAppointmentQueryDto,
  RescheduleAppointmentDto,
  UpdateAppointmentStatusDto,
} from './appointments.dto';

@Controller('appointments')
export class AppointmentsController {
  constructor(
    private readonly appointments: AppointmentsService,
    private readonly queries: AppointmentsQueries,
  ) {}
  @Roles('PATIENT', 'ADMIN') @Post() create(
    @CurrentUser() actor: AuthPrincipal,
    @Body() input: CreateAppointmentDto,
  ) {
    return this.appointments.create(actor, input);
  }
  @Roles('PATIENT', 'DOCTOR') @Get('me') me(
    @CurrentUser() actor: AuthPrincipal,
    @Query() query: AppointmentQueryDto,
  ) {
    return this.queries.ownList(actor, query);
  }
  @Roles('ADMIN') @Get() list(@Query() query: AdminAppointmentQueryDto) {
    return this.queries.adminList(query);
  }
  @Roles('PATIENT', 'DOCTOR', 'ADMIN') @Get(':id') detail(
    @CurrentUser() actor: AuthPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.queries.detail(actor, id);
  }
  @Roles('PATIENT', 'DOCTOR', 'ADMIN') @Patch(':id/cancellation') cancel(
    @CurrentUser() actor: AuthPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CancelAppointmentDto,
  ) {
    return this.appointments.cancel(actor, id, input);
  }
  @Roles('PATIENT', 'ADMIN') @Patch(':id/reschedule') reschedule(
    @CurrentUser() actor: AuthPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: RescheduleAppointmentDto,
  ) {
    return this.appointments.reschedule(actor, id, input);
  }
  @Roles('DOCTOR', 'ADMIN') @Patch(':id/status') status(
    @CurrentUser() actor: AuthPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateAppointmentStatusDto,
  ) {
    return this.appointments.setStatus(actor, id, input);
  }
}
