import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import type { Environment } from '../../config/environment';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  readonly client: PrismaClient;

  constructor(config: ConfigService<Environment, true>) {
    const url = new URL(config.get('DATABASE_URL', { infer: true }));
    url.searchParams.set('connect_timeout', '2');
    url.searchParams.set('pool_timeout', '2');
    this.client = new PrismaClient({
      datasources: { db: { url: url.toString() } },
    });
  }

  async available(): Promise<boolean> {
    try {
      await this.client.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}
