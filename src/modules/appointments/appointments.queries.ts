import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthPrincipal } from '../../common/auth/access';
import { PaginatedResult } from '../../common/http/paginated-result';
import { paginationMeta } from '../../common/validation/pagination.dto';
import { dateRange } from '../../common/validation/time';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { databaseOperation } from '../../infrastructure/database/database-operation';
import {
  AppointmentQueryDto,
  AdminAppointmentQueryDto,
} from './appointments.dto';
import { appointmentScope, appointmentSelect } from './appointment.select';

@Injectable()
export class AppointmentsQueries {
  constructor(private readonly database: DatabaseService) {}
  async next(actor: AuthPrincipal) {
    const appointment = await databaseOperation(() =>
      this.database.client.appointment.findFirst({
        where: {
          patient: { userId: actor.id },
          status: 'CONFIRMED',
          startTime: { gt: new Date() },
        },
        select: appointmentSelect,
        orderBy: [{ startTime: 'asc' }, { id: 'asc' }],
      }),
    );
    return { appointment };
  }
  async detail(actor: AuthPrincipal, id: string) {
    const row = await databaseOperation(() =>
      this.database.client.appointment.findFirst({
        where: { id, ...appointmentScope(actor) },
        select: appointmentSelect,
      }),
    );
    if (!row) throw new NotFoundException();
    return row;
  }
  ownList(actor: AuthPrincipal, query: AppointmentQueryDto) {
    return this.list(query, appointmentScope(actor));
  }
  adminList(query: AdminAppointmentQueryDto) {
    return this.list(query, {
      patientId: query.patientId,
      schedule: query.doctorId ? { doctorId: query.doctorId } : undefined,
    });
  }
  private async list(
    query: AppointmentQueryDto,
    scope: Prisma.AppointmentWhereInput,
  ) {
    const range = dateRange(query.from, query.to);
    const where: Prisma.AppointmentWhereInput = {
      ...scope,
      status: query.status,
      startTime: range ? { gte: range.start } : undefined,
      endTime: range ? { lte: range.end } : undefined,
    };
    const [rows, total] = await databaseOperation(() =>
      this.database.client.$transaction(
        [
          this.database.client.appointment.findMany({
            where,
            select: appointmentSelect,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            skip: (query.page - 1) * query.limit,
            take: query.limit,
          }),
          this.database.client.appointment.count({ where }),
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      ),
    );
    return new PaginatedResult(rows, paginationMeta(query, total));
  }
}
