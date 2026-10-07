import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
  applyDecorators,
} from '@nestjs/common';
import { ApiExtension } from '@nestjs/swagger';
import type { Role } from '@prisma/client';
import type { ContextRequest } from '../http/request-context';

export interface AuthPrincipal {
  id: string;
  role: Role;
}
export const PUBLIC_ROUTE = 'auth:public';
export const REQUIRED_ROLES = 'auth:roles';
export const Public = () =>
  applyDecorators(
    SetMetadata(PUBLIC_ROUTE, true),
    ApiExtension('x-public', true),
  );
export const Roles = (...roles: Role[]) =>
  applyDecorators(
    SetMetadata(REQUIRED_ROLES, roles),
    ApiExtension('x-roles', roles),
  );
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthPrincipal =>
    context.switchToHttp().getRequest<ContextRequest>().user!,
);
