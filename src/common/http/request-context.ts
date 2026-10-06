import type { Request } from 'express';
import type { AuthPrincipal } from '../auth/access';

export interface ContextRequest extends Request {
  requestId: string;
  user?: AuthPrincipal;
}
