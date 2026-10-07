import { CacheModule } from '../../infrastructure/cache/cache.module';
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../infrastructure/database/database.module';
import { PasswordModule } from '../auth/password.module';
import { DoctorsService } from './doctors.service';
import { DoctorsController } from './doctors.controller';
@Module({
  imports: [CacheModule, DatabaseModule, PasswordModule],
  controllers: [DoctorsController],
  providers: [DoctorsService],
})
export class DoctorsModule {}
