import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../infrastructure/database/database.module';
import { AppointmentsController } from './appointments.controller';
import { AppointmentsService } from './appointments.service';
import { AppointmentsQueries } from './appointments.queries';
import { AppointmentAuditService } from './appointment-audit.service';

@Module({
  imports: [DatabaseModule],
  controllers: [AppointmentsController],
  providers: [
    AppointmentsService,
    AppointmentsQueries,
    AppointmentAuditService,
  ],
})
export class AppointmentsModule {}
