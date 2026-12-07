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

@ApiTags('appointments')
@Controller('appointments')
export class AppointmentsController {
  constructor(
    private readonly appointments: AppointmentsService,
    private readonly queries: AppointmentsQueries,
  ) {}
  @ApiEndpoint('Book an available slot', 'Appointment', {
    status: 201,
    paginated: false,
    description:
      'PATIENT books for self and must omit patientId. ADMIN must provide patientId. Schedule must be future, AVAILABLE, and participants active. Audit and slot occupancy commit atomically.',
  })
  @Roles('PATIENT', 'ADMIN')
  @Post()
  create(
    @CurrentUser() actor: AuthPrincipal,
    @Body() input: CreateAppointmentDto,
  ) {
    return this.appointments.create(actor, input);
  }
  @ApiEndpoint('List own appointments', 'Appointment', {
    status: 200,
    paginated: true,
  })
  @Roles('PATIENT', 'DOCTOR')
  @Get('me')
  me(@CurrentUser() actor: AuthPrincipal, @Query() query: AppointmentQueryDto) {
    return this.queries.ownList(actor, query);
  }
  @ApiEndpoint('Read next upcoming patient appointment', 'NextAppointment', {
    description:
      'Returns the earliest future confirmed appointment for the authenticated patient, or null when none exists.',
  })
  @Roles('PATIENT')
  @Get('me/next')
  next(@CurrentUser() actor: AuthPrincipal) {
    return this.queries.next(actor);
  }
  @ApiEndpoint('List appointments (admin)', 'Appointment', {
    status: 200,
    paginated: true,
  })
  @Roles('ADMIN')
  @Get()
  list(@Query() query: AdminAppointmentQueryDto) {
    return this.queries.adminList(query);
  }
  @ApiEndpoint('Read scoped appointment including reason', 'Appointment', {
    status: 200,
    paginated: false,
  })
  @Roles('PATIENT', 'DOCTOR', 'ADMIN')
  @Get(':id')
  detail(
    @CurrentUser() actor: AuthPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.queries.detail(actor, id);
  }
  @ApiEndpoint('Cancel before startTime (idempotent)', 'Appointment', {
    status: 200,
    paginated: false,
  })
  @Roles('PATIENT', 'DOCTOR', 'ADMIN')
  @Patch(':id/cancellation')
  cancel(
    @CurrentUser() actor: AuthPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CancelAppointmentDto,
  ) {
    return this.appointments.cancel(actor, id, input);
  }
  @ApiEndpoint(
    'Reschedule before startTime to the same doctor',
    'Appointment',
    { status: 200, paginated: false },
  )
  @Roles('PATIENT', 'ADMIN')
  @Patch(':id/reschedule')
  reschedule(
    @CurrentUser() actor: AuthPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: RescheduleAppointmentDto,
  ) {
    return this.appointments.reschedule(actor, id, input);
  }
  @ApiEndpoint('Complete or mark NO_SHOW at or after endTime', 'Appointment', {
    status: 200,
    paginated: false,
  })
  @Roles('DOCTOR', 'ADMIN')
  @Patch(':id/status')
  status(
    @CurrentUser() actor: AuthPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateAppointmentStatusDto,
  ) {
    return this.appointments.setStatus(actor, id, input);
  }
}
