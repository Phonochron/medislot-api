import { CacheModule } from '../../infrastructure/cache/cache.module';
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../infrastructure/database/database.module';
import { SpecialitiesService } from './specialities.service';
import { SpecialitiesController } from './specialities.controller';
@Module({
  imports: [CacheModule, DatabaseModule],
  controllers: [SpecialitiesController],
  providers: [SpecialitiesService],
})
export class SpecialitiesModule {}
