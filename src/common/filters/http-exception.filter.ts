import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import type { Response } from 'express';
import type { ContextRequest } from '../http/request-context';
import { HttpLogger } from '../../infrastructure/logging/http-logger.service';

const codes: Record<number, string> = {
  400: 'VALIDATION_ERROR',
  413: 'VALIDATION_ERROR',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'RESOURCE_NOT_FOUND',
  409: 'CONFLICT',
  429: 'RATE_LIMIT_EXCEEDED',
  503: 'DATABASE_UNAVAILABLE',
};

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: HttpLogger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<ContextRequest>();
    const response = http.getResponse<Response>();
    // Express body-parser errors are not Nest HttpExceptions.
    const bodyTooLarge =
      exception instanceof Error &&
      'type' in exception &&
      exception.type === 'entity.too.large';
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : bodyTooLarge
          ? 413
          : 500;
    const payload =
      exception instanceof HttpException ? exception.getResponse() : undefined;
    const explicitCode =
      typeof payload === 'object' &&
      payload !== null &&
      'code' in payload &&
      typeof payload.code === 'string'
        ? payload.code
        : undefined;
    const message =
      typeof payload === 'object' && payload !== null && 'message' in payload
        ? payload.message
        : typeof payload === 'string'
          ? payload
          : 'Internal server error';
    if (status >= 500) this.logger.unexpected(request.requestId);
    const safeMessage =
      status === 400 && !Array.isArray(message)
        ? 'Invalid request'
        : status === 413
          ? 'Request body is too large'
          : message;
    response.status(status).json({
      success: false,
      statusCode: status,
      code:
        status >= 500
          ? status === 503 && explicitCode === 'TRANSACTION_RETRY_EXHAUSTED'
            ? explicitCode
            : (codes[status] ?? 'INTERNAL_ERROR')
          : (explicitCode ?? codes[status] ?? 'INTERNAL_ERROR'),
      message: status >= 500 ? 'Service temporarily unavailable' : safeMessage,
      requestId: request.requestId,
    });
  }
}
