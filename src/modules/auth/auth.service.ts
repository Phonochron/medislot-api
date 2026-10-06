import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import { PasswordService } from './password.service';
import { LoginDto, RegisterDto } from './auth.dto';
import { tokenLifetime } from './token-options';
@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}
  async register(input: RegisterDto) {
    const { email, password, ...profile } = input;
    return this.users.register(
      email,
      await this.passwords.hash(password),
      profile,
    );
  }
  async login(input: LoginDto) {
    const credentials = await this.users.credentials(input.email);
    const valid = await this.passwords.verify(
      input.password,
      credentials?.passwordHash,
    );
    if (!valid || !credentials?.isActive)
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    const user = await this.users.profile(credentials.id);
    if (!user.isActive)
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    const expiresIn = tokenLifetime(
      this.config.getOrThrow<string>('JWT_EXPIRES_IN'),
    );
    const accessToken = await this.jwt.signAsync(
      {},
      { subject: user.id, expiresIn },
    );
    return { accessToken, tokenType: 'Bearer', expiresIn, user };
  }
}
