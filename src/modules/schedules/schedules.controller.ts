import { ApiTags } from '@nestjs/swagger';
import { ApiEndpoint } from '../../common/openapi/api-endpoint';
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
@ApiTags('schedules')
@Controller()
export class SchedulesController {
  constructor(private readonly schedules: SchedulesService) {}
  @ApiEndpoint('List future available doctor slots', 'Schedule', {
    status: 200,
    paginated: true,
  })
  @Public()
  @Get('doctors/:id/schedules')
  publicList(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ScheduleRangeQueryDto,
  ) {
    return this.schedules.publicList(id, query);
  }
  @ApiEndpoint('List own doctor slots', 'Schedule', {
    status: 200,
    paginated: true,
  })
  @Roles('DOCTOR')
  @Get('schedules/me')
  me(
    @CurrentUser() actor: AuthPrincipal,
    @Query() query: ScheduleListQueryDto,
  ) {
    return this.schedules.ownList(actor, query);
  }
  @ApiEndpoint('List schedules (admin)', 'Schedule', {
    status: 200,
    paginated: true,
  })
  @Roles('ADMIN')
  @Get('schedules')
  list(@Query() query: ScheduleListQueryDto) {
    return this.schedules.adminList(query);
  }
  @ApiEndpoint('Create future nonoverlapping slot', 'Schedule', {
    status: 201,
    paginated: false,
  })
  @Roles('DOCTOR', 'ADMIN')
  @Post('schedules')
  create(
    @CurrentUser() actor: AuthPrincipal,
    @Body() input: CreateScheduleDto,
  ) {
    return this.schedules.create(actor, input);
  }
  @ApiEndpoint(
    'Update slot without active booking/history restrictions',
    'Schedule',
    { status: 200, paginated: false },
  )
  @Roles('DOCTOR', 'ADMIN')
  @Patch('schedules/:id')
  update(
    @CurrentUser() actor: AuthPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateScheduleDto,
  ) {
    return this.schedules.update(actor, id, input);
  }
  @ApiEndpoint('Delete slot without history', 'Schedule', {
    status: 204,
    paginated: false,
  })
  @Roles('DOCTOR', 'ADMIN')
  @HttpCode(204)
  @Delete('schedules/:id')
  remove(
    @CurrentUser() actor: AuthPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.schedules.remove(actor, id);
  }
}
