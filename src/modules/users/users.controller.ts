import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import {
  CurrentUser,
  Roles,
  type AuthPrincipal,
} from '../../common/auth/access';
import {
  AdminUpdateUserDto,
  UpdateProfileDto,
  UserListQueryDto,
} from '../../common/validation/profile.dto';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}
  @Get('me') me(@CurrentUser() user: AuthPrincipal) {
    return this.users.profile(user.id);
  }
  @Patch('me') updateMe(
    @CurrentUser() user: AuthPrincipal,
    @Body() input: UpdateProfileDto,
  ) {
    return this.users.update(user.id, input, user);
  }
  @Roles('ADMIN') @Get() list(@Query() query: UserListQueryDto) {
    return this.users.list(query);
  }
  @Roles('ADMIN') @Get(':id') detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.profile(id);
  }
  @Roles('ADMIN') @Patch(':id') update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: AdminUpdateUserDto,
    @CurrentUser() actor: AuthPrincipal,
  ) {
    return this.users.update(id, input, actor);
  }
}
