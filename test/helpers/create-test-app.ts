import { Body, Controller, Get, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { IsEmail } from 'class-validator';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { configureApplication } from '../../src/config/configure-application';
import { DatabaseService } from '../../src/infrastructure/database/database.service';
import { RedisService } from '../../src/infrastructure/cache/redis.service';
import { Public } from '../../src/common/auth/access';

class ProbeDto {
  @IsEmail()
  email!: string;
}

@Controller('test-probe')
@Public()
class TestProbeController {
  @Get()
  get(): { ok: boolean } {
    return { ok: true };
  }

  @Post()
  post(@Body() input: ProbeDto): ProbeDto {
    return input;
  }

  @Get('error')
  error(): never {
    throw new Error('sensitive-password-and-token');
  }
}

export async function createTestApp(
  dependencies: { database?: boolean; redis?: boolean } = {},
): Promise<NestExpressApplication> {
  const module = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [TestProbeController],
  })
    .overrideProvider(DatabaseService)
    .useValue({ available: async () => dependencies.database ?? true })
    .overrideProvider(RedisService)
    .useValue({ available: async () => dependencies.redis ?? true })
    .compile();
  const app = module.createNestApplication<NestExpressApplication>({
    bodyParser: false,
  });
  configureApplication(app);
  await app.init();
  return app;
}
