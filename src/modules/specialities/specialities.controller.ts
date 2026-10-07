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
import { Public, Roles } from '../../common/auth/access';
import { PaginationDto } from '../../common/validation/pagination.dto';
import { SpecialitiesService } from './specialities.service';
import { CreateSpecialityDto, UpdateSpecialityDto } from './specialities.dto';
@ApiTags('specialities')
@Controller('specialities')
export class SpecialitiesController {
  constructor(private readonly specialities: SpecialitiesService) {}
  @ApiEndpoint('List specialities', 'Speciality', {
    status: 200,
    paginated: true,
  })
  @Public()
  @Get()
  list(@Query() query: PaginationDto) {
    return this.specialities.list(query);
  }
  @ApiEndpoint('Create speciality (admin)', 'Speciality', {
    status: 201,
    paginated: false,
  })
  @Roles('ADMIN')
  @Post()
  create(@Body() input: CreateSpecialityDto) {
    return this.specialities.create(input);
  }
  @ApiEndpoint('Update speciality (admin)', 'Speciality', {
    status: 200,
    paginated: false,
  })
  @Roles('ADMIN')
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateSpecialityDto,
  ) {
    return this.specialities.update(id, input);
  }
  @ApiEndpoint('Delete unused speciality (admin)', 'Speciality', {
    status: 204,
    paginated: false,
  })
  @Roles('ADMIN')
  @HttpCode(204)
  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.specialities.remove(id);
  }
}
