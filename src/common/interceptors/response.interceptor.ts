import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { map, Observable } from 'rxjs';
import { PaginatedResult } from '../http/paginated-result';

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return next.handle().pipe(
      map((data: unknown) => ({
        success: true,
        data: data instanceof PaginatedResult ? data.data : data,
        ...(data instanceof PaginatedResult ? { meta: data.meta } : {}),
        message: 'Request successful',
      })),
    );
  }
}
