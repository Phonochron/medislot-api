import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

@Injectable()
export class AppointmentAuditService {
  // The transaction client is mandatory: audit cannot commit independently.
  async record(
    tx: Prisma.TransactionClient,
    data: Prisma.AppointmentAuditUncheckedCreateInput,
  ) {
    return tx.appointmentAudit.create({ data });
  }
}
