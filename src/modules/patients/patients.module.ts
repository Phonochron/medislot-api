import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { PatientsService } from './patients.service';
import { PatientsController } from './patients.controller';
@Module({
  imports: [UsersModule],
  controllers: [PatientsController],
  providers: [PatientsService],
})
export class PatientsModule {}
