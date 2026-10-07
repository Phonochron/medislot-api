import { ConsoleLogger, LogLevel, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Response } from 'express';
import helmet from 'helmet';
import { Environment } from './environment';
import { ContextRequest } from '../common/http/request-context';
import { HttpExceptionFilter } from '../common/filters/http-exception.filter';
import { ResponseInterceptor } from '../common/interceptors/response.interceptor';
import { HttpLogger } from '../infrastructure/logging/http-logger.service';
import { configureOpenApi } from './configure-openapi';

export function configureApplication(app: NestExpressApplication): void {
  const config = app.get(ConfigService<Environment, true>);
  const logger = app.get(HttpLogger);
  const levels: Record<Environment['LOG_LEVEL'], LogLevel[]> = {
    error: ['error'],
    warn: ['error', 'warn'],
    info: ['error', 'warn', 'log'],
    debug: ['error', 'warn', 'log', 'debug'],
  };
  app.useLogger(
    new ConsoleLogger({
      json: true,
      colors: false,
      logLevels: levels[config.get('LOG_LEVEL', { infer: true })],
    }),
  );
  app.setGlobalPrefix('api/v1');
  app.use(helmet());
  app.use((req: ContextRequest, res: Response, next: NextFunction) => {
    // Generate locally rather than trusting an arbitrary client-supplied ID.
    req.requestId = randomUUID();
    res.setHeader('X-Request-Id', req.requestId);
    res.setHeader('Cache-Control', 'no-store');
    const started = performance.now();
    res.on('finish', () =>
      logger.completed({
        event: 'http_request_completed',
        // Express route template contains no concrete IDs or query parameters.
        route:
          typeof req.route?.path === 'string' ? req.route.path : 'unmatched',
        requestId: req.requestId,
        method: req.method,
        statusCode: res.statusCode,
        durationMs: Math.round(performance.now() - started),
      }),
    );
    next();
  });
  app.enableCors({
    origin: config.get('CORS_ORIGINS', { infer: true }),
    credentials: false,
  });
  app.useBodyParser('json', { limit: '32kb' });
  app.useBodyParser('urlencoded', { extended: false, limit: '32kb' });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter(logger));
  app.useGlobalInterceptors(new ResponseInterceptor());
  configureOpenApi(app);
  app.enableShutdownHooks();
}
