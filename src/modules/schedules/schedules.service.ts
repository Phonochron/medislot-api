import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type ScheduleStatus } from '@prisma/client';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { databaseOperation } from '../../infrastructure/database/database-operation';
import { databaseConflict } from '../../infrastructure/database/database-error';
import type { AuthPrincipal } from '../../common/auth/access';
import { dateRange, futureSlot } from '../../common/validation/time';
import { PaginatedResult } from '../../common/http/paginated-result';
import { paginationMeta } from '../../common/validation/pagination.dto';
import {
  CreateScheduleDto,
  ScheduleListQueryDto,
  ScheduleRangeQueryDto,
  UpdateScheduleDto,
} from './schedules.dto';
import { scheduleSelect } from './schedule.select';

@Injectable()
export class SchedulesService {
  constructor(private readonly database: DatabaseService) {}
  async publicList(doctorId: string, query: ScheduleRangeQueryDto) {
    const doctor = await databaseOperation(() =>
      this.database.client.doctor.findFirst({
        where: { id: doctorId, user: { isActive: true } },
        select: { id: true },
      }),
    );
    if (!doctor) throw new NotFoundException();
    const range = dateRange(query.from, query.to);
    return this.listWhere(query, {
      doctorId,
      doctor: { user: { isActive: true } },
      status: 'AVAILABLE',
      startTime: { gt: new Date(), ...(range ? { gte: range.start } : {}) },
      endTime: range ? { lte: range.end } : undefined,
      appointments: { none: { status: 'CONFIRMED' } },
    });
  }
  async ownList(actor: AuthPrincipal, query: ScheduleListQueryDto) {
    const doctor = await databaseOperation(() =>
      this.database.client.doctor.findUnique({
        where: { userId: actor.id },
        select: { id: true },
      }),
    );
    if (!doctor) throw new NotFoundException();
    if (query.doctorId && query.doctorId !== doctor.id)
      throw new NotFoundException();
    return this.adminList({ ...query, doctorId: doctor.id });
  }
  adminList(query: ScheduleListQueryDto) {
    const range = dateRange(query.from, query.to);
    return this.listWhere(query, {
      doctorId: query.doctorId,
      status: query.status,
      startTime: range ? { gte: range.start } : undefined,
      endTime: range ? { lte: range.end } : undefined,
    });
  }
  private async listWhere(
    query: ScheduleRangeQueryDto,
    where: Prisma.ScheduleWhereInput,
  ) {
    const [rows, total] = await databaseOperation(() =>
      this.database.client.$transaction(
        [
          this.database.client.schedule.findMany({
            where,
            select: scheduleSelect,
            orderBy: [{ startTime: 'asc' }, { id: 'asc' }],
            skip: (query.page - 1) * query.limit,
            take: query.limit,
          }),
          this.database.client.schedule.count({ where }),
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      ),
    );
    return new PaginatedResult(rows, paginationMeta(query, total));
  }
  async create(actor: AuthPrincipal, input: CreateScheduleDto) {
    if (actor.role === 'DOCTOR' && input.doctorId !== undefined)
      throw new BadRequestException(['doctorId is derived from your account']);
    if (actor.role === 'ADMIN' && !input.doctorId)
      throw new BadRequestException(['doctorId is required for admin']);
    return databaseOperation(() =>
      this.database.client.$transaction(async (tx) => {
        const doctor =
          actor.role === 'DOCTOR'
            ? await tx.doctor.findUnique({
                where: { userId: actor.id },
                select: { id: true },
              })
            : await tx.doctor.findUnique({
                where: { id: input.doctorId! },
                select: { id: true },
              });
        if (!doctor) throw new NotFoundException();
        // Serialize the application's slot writers for this doctor; the exclusion
        // constraint remains the final invariant for writes outside this protocol.
        await tx.$queryRaw`SELECT id FROM doctors WHERE id=${doctor.id}::uuid FOR UPDATE`;
        const start = new Date(input.startTime),
          end = new Date(input.endTime);
        futureSlot(start, end);
        const id = await this.write(
          tx,
          'CREATE',
          null,
          doctor.id,
          start,
          end,
          'AVAILABLE',
        );
        return tx.schedule.findUniqueOrThrow({
          where: { id },
          select: scheduleSelect,
        });
      }),
    );
  }
  update(actor: AuthPrincipal, id: string, input: UpdateScheduleDto) {
    return databaseOperation(() =>
      this.database.client.$transaction(async (tx) => {
        const slot = await this.lockOwned(tx, actor, id);
        const start =
          input.startTime === undefined
            ? slot.startTime
            : new Date(input.startTime);
        const end =
          input.endTime === undefined ? slot.endTime : new Date(input.endTime);
        const changesTime =
          start.getTime() !== slot.startTime.getTime() ||
          end.getTime() !== slot.endTime.getTime();
        const status = input.status ?? slot.status;
        await this.guardHistory(
          tx,
          id,
          changesTime,
          false,
          status === 'UNAVAILABLE',
        );
        if (slot.status === 'BOOKED' && status !== 'BOOKED')
          throw new ConflictException({
            code: 'SLOT_UNAVAILABLE',
            message:
              'Booked schedule status is controlled by appointment lifecycle',
          });
        if (slot.startTime.getTime() <= Date.now())
          throw new ConflictException({
            code: 'APPOINTMENT_TIME_RESTRICTION',
            message: 'Schedule has already started',
          });
        futureSlot(start, end);
        await this.write(tx, 'UPDATE', id, slot.doctorId, start, end, status);
        return tx.schedule.findUniqueOrThrow({
          where: { id },
          select: scheduleSelect,
        });
      }),
    );
  }
  remove(actor: AuthPrincipal, id: string) {
    return databaseOperation(() =>
      this.database.client.$transaction(async (tx) => {
        const slot = await this.lockOwned(tx, actor, id);
        await this.guardHistory(tx, id, true, true, false);
        futureSlot(slot.startTime, slot.endTime);
        await this.write(
          tx,
          'DELETE',
          id,
          slot.doctorId,
          slot.startTime,
          slot.endTime,
          slot.status,
        );
      }),
    );
  }
  private async lockOwned(
    tx: Prisma.TransactionClient,
    actor: AuthPrincipal,
    id: string,
  ) {
    // Scope ownership in the lock query; other doctors' records are always 404.
    const rows =
      actor.role === 'ADMIN'
        ? await tx.$queryRaw<
            { id: string }[]
          >`SELECT id FROM schedules WHERE id=${id}::uuid FOR UPDATE`
        : await tx.$queryRaw<
            { id: string }[]
          >`SELECT s.id FROM schedules s JOIN doctors d ON d.id=s.doctor_id WHERE s.id=${id}::uuid AND d.user_id=${actor.id}::uuid FOR UPDATE OF s`;
    if (!rows.length) throw new NotFoundException();
    return tx.schedule.findUniqueOrThrow({
      where: { id },
      select: scheduleSelect,
    });
  }
  private async guardHistory(
    tx: Prisma.TransactionClient,
    id: string,
    changesTime: boolean,
    deleting: boolean,
    closing: boolean,
  ) {
    if (
      (changesTime || deleting || closing) &&
      (await tx.appointment.count({
        where: { scheduleId: id, status: 'CONFIRMED' },
      }))
    )
      throw new ConflictException({
        code: 'SCHEDULE_HAS_ACTIVE_APPOINTMENT',
        message: 'Schedule has an active appointment',
      });
    if (changesTime || deleting) {
      const history = await tx.appointment.count({ where: { scheduleId: id } });
      const audits = history
        ? 0
        : await tx.appointmentAudit.count({
            where: { OR: [{ oldScheduleId: id }, { newScheduleId: id }] },
          });
      if (history || audits)
        throw new ConflictException({
          code: 'SCHEDULE_HAS_HISTORY',
          message: 'Schedule has appointment history',
        });
    }
  }
  private async write(
    tx: Prisma.TransactionClient,
    operation: 'CREATE' | 'UPDATE' | 'DELETE',
    id: string | null,
    doctorId: string,
    start: Date,
    end: Date,
    status: ScheduleStatus,
  ) {
    const rows = await tx.$queryRaw<
      { result: { id?: string; constraint?: string; sqlState?: string } }[]
    >`SELECT write_schedule(${operation}::text, ${id}::uuid, ${doctorId}::uuid, ${start}::timestamptz, ${end}::timestamptz, ${status}::schedule_status) AS result`;
    const result = rows[0]?.result;
    if (result?.constraint) {
      const conflict = databaseConflict(result);
      if (conflict) throw conflict;
      throw new InternalServerErrorException();
    }
    if (!result?.id) throw new InternalServerErrorException();
    return result.id;
  }
}
