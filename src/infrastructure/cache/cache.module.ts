import { Module } from '@nestjs/common';
import { RedisService } from './redis.service';
import { MetadataCacheService } from './metadata-cache.service';

@Module({
  providers: [RedisService, MetadataCacheService],
  exports: [RedisService, MetadataCacheService],
})
export class CacheModule {}
