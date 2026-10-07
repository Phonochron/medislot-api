import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import type { Environment } from '../../config/environment';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly client: Redis;
  private connecting?: Promise<void>;
  private retryAfter = 0;
  private closed = false;

  constructor(config: ConfigService<Environment, true>) {
    this.client = new Redis(config.get('REDIS_URL', { infer: true }), {
      lazyConnect: true,
      connectTimeout: 150,
      commandTimeout: 150,
      maxRetriesPerRequest: 0,
      enableOfflineQueue: false,
      autoResendUnfulfilledCommands: false,
      retryStrategy: () => null,
    });
    this.client.on('error', () => {
      /* Errors are represented as degraded health, without credentials. */
    });
  }

  async available(): Promise<boolean> {
    try {
      return (await this.execute(() => this.client.ping())) === 'PONG';
    } catch {
      return false;
    }
  }

  get(key: string): Promise<string | null> {
    return this.execute(() => this.client.get(key));
  }

  set(key: string, value: string, ttl: number): Promise<unknown> {
    return this.execute(() => this.client.set(key, value, 'EX', ttl));
  }

  remove(key: string): Promise<unknown> {
    return this.execute(() => this.client.del(key));
  }

  private async execute<T>(operation: () => Promise<T>): Promise<T> {
    if (this.closed) throw new Error('Redis stopped');
    try {
      if (this.client.status !== 'ready') {
        if (Date.now() < this.retryAfter) throw new Error('Redis cooling down');
        this.connecting ??= this.connect();
        await this.connecting;
      }
      return await operation();
    } catch {
      // Concurrent callers share the failed connection; close it only once.
      if (Date.now() >= this.retryAfter) {
        this.retryAfter = Date.now() + 1000;
        this.client.disconnect();
      }
      throw new Error('Redis unavailable');
    }
  }

  private async connect(): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        this.client.connect(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Redis timeout')), 150);
        }),
      ]);
    } finally {
      clearTimeout(timer);
      this.connecting = undefined;
    }
  }

  onModuleDestroy(): void {
    this.closed = true;
    this.client.disconnect();
  }
}
