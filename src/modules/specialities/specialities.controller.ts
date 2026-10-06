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
@Controller('specialities')
export class SpecialitiesController {
  constructor(private readonly specialities: SpecialitiesService) {}
  @Public() @Get() list(@Query() query: PaginationDto) {
    return this.specialities.list(query);
  }
  @Roles('ADMIN') @Post() create(@Body() input: CreateSpecialityDto) {
    return this.specialities.create(input);
  }
  @Roles('ADMIN') @Patch(':id') update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateSpecialityDto,
  ) {
    return this.specialities.update(id, input);
  }
  @Roles('ADMIN') @HttpCode(204) @Delete(':id') remove(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.specialities.remove(id);
  }
}
