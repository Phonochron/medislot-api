import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { DatabaseService } from '../database/database.service';
import { RedisService } from '../cache/redis.service';
import { Public } from '../../common/auth/access';
import { ApiTags } from '@nestjs/swagger';
import { ApiEndpoint } from '../../common/openapi/api-endpoint';

@SkipThrottle()
@Public()
@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
  ) {}

  @Get('live')
  @ApiEndpoint('Process liveness', 'LiveHealth')
  live(): { status: string } {
    return { status: 'ok' };
  }

  @Get('ready')
  @ApiEndpoint(
    'Database readiness; Redis failure degrades status',
    'ReadyHealth',
  )
  async ready(): Promise<unknown> {
    const [database, redis] = await Promise.all([
      this.database.available(),
      this.redis.available(),
    ]);
    if (!database) throw new ServiceUnavailableException();
    return {
      status: redis ? 'ok' : 'degraded',
      dependencies: { database: 'up', redis: redis ? 'up' : 'down' },
    };
  }
}
