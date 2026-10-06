import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { isUUID } from 'class-validator';
import type { Role } from '@prisma/client';
import type { ContextRequest } from '../http/request-context';
import { PUBLIC_ROUTE, REQUIRED_ROLES } from './access';
import { UsersService } from '../../modules/users/users.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly users: UsersService,
  ) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (
      this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE, [
        context.getHandler(),
        context.getClass(),
      ])
    )
      return true;
    const request = context.switchToHttp().getRequest<ContextRequest>();
    const match = /^Bearer ([^\s]+)$/i.exec(
      request.headers.authorization ?? '',
    );
    if (!match?.[1]) throw new UnauthorizedException();
    let subject: string;
    try {
      const claims = await this.jwt.verifyAsync<Record<string, unknown>>(
        match[1],
        {
          algorithms: ['HS256'],
          issuer: 'medislot-api',
          audience: 'medislot-api',
        },
      );
      if (
        typeof claims.sub !== 'string' ||
        !isUUID(claims.sub) ||
        typeof claims.exp !== 'number'
      )
        throw new Error('Invalid claims');
      subject = claims.sub;
    } catch {
      throw new UnauthorizedException();
    }
    const user = await this.users.principal(subject);
    if (!user?.isActive) throw new UnauthorizedException();
    request.user = { id: user.id, role: user.role };
    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[]>(REQUIRED_ROLES, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles?.length) return true;
    const user = context.switchToHttp().getRequest<ContextRequest>().user;
    if (!user || !roles.includes(user.role)) throw new ForbiddenException();
    return true;
  }
}
