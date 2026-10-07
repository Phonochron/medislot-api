import { ApiTags } from '@nestjs/swagger';
import { ApiEndpoint } from '../../common/openapi/api-endpoint';
import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  CurrentUser,
  Public,
  type AuthPrincipal,
} from '../../common/auth/access';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import { LoginDto, RegisterDto } from './auth.dto';
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly users: UsersService,
  ) {}
  @ApiEndpoint('Register a PATIENT account', 'User', {
    status: 201,
    paginated: false,
  })
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('register')
  register(@Body() input: RegisterDto) {
    return this.auth.register(input);
  }
  @ApiEndpoint('Login', 'Login', { status: 200, paginated: false })
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(200)
  @Post('login')
  login(@Body() input: LoginDto) {
    return this.auth.login(input);
  }
  @ApiEndpoint('Read current user profile', 'User', {
    status: 200,
    paginated: false,
  })
  @Get('profile')
  profile(@CurrentUser() user: AuthPrincipal) {
    return this.users.profile(user.id);
  }
}
