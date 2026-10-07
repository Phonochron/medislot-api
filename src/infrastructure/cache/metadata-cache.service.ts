import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from './redis.service';

export interface CacheEntry<T> {
  key: string;
  ttl: number;
  decode: (value: unknown) => T;
  cacheable?: (value: T) => boolean;
}

// Only public metadata belongs here. Database failures must propagate normally.
@Injectable()
export class MetadataCacheService {
  private readonly logger = new Logger(MetadataCacheService.name);
  private nextWarning = 0;

  constructor(private readonly redis: RedisService) {}

  async remember<T>(entry: CacheEntry<T>, load: () => Promise<T>): Promise<T> {
    try {
      const stored = await this.redis.get(entry.key);
      if (stored !== null) return entry.decode(JSON.parse(stored));
    } catch {
      this.warn('read');
    }
    const value = await load();
    if (entry.cacheable?.(value) === false) return value;
    try {
      const serialized = JSON.stringify(value);
      if (Buffer.byteLength(serialized) <= 1024 * 1024)
        await this.redis.set(entry.key, serialized, entry.ttl);
    } catch {
      this.warn('write');
    }
    return value;
  }

  async invalidate(key: string): Promise<void> {
    try {
      await this.redis.remove(key);
    } catch {
      this.warn('invalidate');
    }
  }

  private warn(operation: string): void {
    if (Date.now() < this.nextWarning) return;
    this.nextWarning = Date.now() + 10000;
    // Never log URLs, keys, payloads, credentials or raw Redis errors.
    this.logger.warn({ event: 'metadata_cache_unavailable', operation });
  }
}
