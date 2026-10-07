import { ApiTags } from '@nestjs/swagger';
import { ApiEndpoint } from '../../common/openapi/api-endpoint';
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

@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}
  @ApiEndpoint('Read own profile', 'User', { status: 200, paginated: false })
  @Get('me')
  me(@CurrentUser() user: AuthPrincipal) {
    return this.users.profile(user.id);
  }
  @ApiEndpoint('Update own profile', 'User', { status: 200, paginated: false })
  @Patch('me')
  updateMe(
    @CurrentUser() user: AuthPrincipal,
    @Body() input: UpdateProfileDto,
  ) {
    return this.users.update(user.id, input, user);
  }
  @ApiEndpoint('List users (admin)', 'User', { status: 200, paginated: true })
  @Roles('ADMIN')
  @Get()
  list(@Query() query: UserListQueryDto) {
    return this.users.list(query);
  }
  @ApiEndpoint('Read user (admin)', 'User', { status: 200, paginated: false })
  @Roles('ADMIN')
  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.profile(id);
  }
  @ApiEndpoint('Update or deactivate user (admin)', 'User', {
    status: 200,
    paginated: false,
  })
  @Roles('ADMIN')
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: AdminUpdateUserDto,
    @CurrentUser() actor: AuthPrincipal,
  ) {
    return this.users.update(id, input, actor);
  }
}
