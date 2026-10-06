import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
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
import { SchedulesService } from './schedules.service';
import {
  CreateScheduleDto,
  ScheduleListQueryDto,
  ScheduleRangeQueryDto,
  UpdateScheduleDto,
} from './schedules.dto';
@Controller()
export class SchedulesController {
  constructor(private readonly schedules: SchedulesService) {}
  @Public() @Get('doctors/:id/schedules') publicList(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ScheduleRangeQueryDto,
  ) {
    return this.schedules.publicList(id, query);
  }
  @Roles('DOCTOR') @Get('schedules/me') me(
    @CurrentUser() actor: AuthPrincipal,
    @Query() query: ScheduleListQueryDto,
  ) {
    return this.schedules.ownList(actor, query);
  }
  @Roles('ADMIN') @Get('schedules') list(@Query() query: ScheduleListQueryDto) {
    return this.schedules.adminList(query);
  }
  @Roles('DOCTOR', 'ADMIN') @Post('schedules') create(
    @CurrentUser() actor: AuthPrincipal,
    @Body() input: CreateScheduleDto,
  ) {
    return this.schedules.create(actor, input);
  }
  @Roles('DOCTOR', 'ADMIN') @Patch('schedules/:id') update(
    @CurrentUser() actor: AuthPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateScheduleDto,
  ) {
    return this.schedules.update(actor, id, input);
  }
  @Roles('DOCTOR', 'ADMIN') @HttpCode(204) @Delete('schedules/:id') remove(
    @CurrentUser() actor: AuthPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.schedules.remove(actor, id);
  }
}
