import { CacheModule } from '../../infrastructure/cache/cache.module';
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../infrastructure/database/database.module';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
@Module({
  imports: [CacheModule, DatabaseModule],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
