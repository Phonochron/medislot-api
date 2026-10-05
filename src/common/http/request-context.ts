import type { Request } from 'express';

export interface ContextRequest extends Request {
  requestId: string;
}
