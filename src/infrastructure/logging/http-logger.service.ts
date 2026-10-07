import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class HttpLogger {
  private readonly logger = new Logger('HTTP');

  completed(event: {
    requestId: string;
    event: 'http_request_completed';
    route: string;
    method: string;
    statusCode: number;
    durationMs: number;
  }): void {
    // Deliberately excludes URL/query/body/headers, which may contain private data.
    this.logger.log(event);
  }

  unexpected(requestId: string): void {
    this.logger.error({ requestId, event: 'unexpected_error' });
  }
}
