import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type ScheduleStatus } from '@prisma/client';
import type { AuthPrincipal } from '../../common/auth/access';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { databaseTransaction } from '../../infrastructure/database/database-transaction';
import {
  CreateAppointmentDto,
  CancelAppointmentDto,
  RescheduleAppointmentDto,
  UpdateAppointmentStatusDto,
} from './appointments.dto';
import { appointmentSelect } from './appointment.select';
import {
  appointmentConflict,
  requireBeforeStart,
  requireCancellable,
  requireReschedulable,
  requireAttendanceTransition,
} from './appointment.rules';
import { AppointmentAuditService } from './appointment-audit.service';
import {
  lockAppointment,
  lockSchedules,
  requireActiveParticipants,
  databaseNow,
  appointmentWriteId,
} from './appointment-transaction';

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AppointmentAuditService,
  ) {}
  create(actor: AuthPrincipal, input: CreateAppointmentDto) {
    if (actor.role === 'PATIENT' && input.patientId !== undefined)
      throw new BadRequestException(['patientId is derived from your account']);
    if (actor.role === 'ADMIN' && !input.patientId)
      throw new BadRequestException(['patientId is required for admin']);
    return this.transaction(async (tx) => {
      const patient = await tx.patient.findUnique({
        where:
          actor.role === 'ADMIN'
            ? { id: input.patientId! }
            : { userId: actor.id },
        select: { id: true },
      });
      if (!patient) throw new NotFoundException();
      const slot = (await lockSchedules(tx, [input.scheduleId]))[0]!;
      await requireActiveParticipants(tx, patient.id, slot.doctorId);
      requireBeforeStart(slot.startTime, await databaseNow(tx));
      await this.requireAvailable(tx, slot.id, slot.status);
      await this.requireNoOverlap(tx, patient.id, slot.startTime, slot.endTime);
      const rows = await tx.$queryRaw<
        { result: { id?: string; constraint?: string; sqlState?: string } }[]
      >`
        SELECT create_appointment(${patient.id}::uuid, ${slot.id}::uuid, ${input.reason ?? null}::text) AS result`;
      const id = appointmentWriteId(rows[0]?.result);
      await tx.schedule.update({
        where: { id: slot.id },
        data: { status: 'BOOKED' },
      });
      await this.audit.record(tx, {
        appointmentId: id,
        actorUserId: actor.id,
        action: 'CREATED',
        newStatus: 'CONFIRMED',
        newScheduleId: slot.id,
      });
      return tx.appointment.findUniqueOrThrow({
        where: { id },
        select: appointmentSelect,
      });
    });
  }
  cancel(actor: AuthPrincipal, id: string, input: CancelAppointmentDto) {
    return this.transaction(async (tx) => {
      const row = await lockAppointment(tx, actor, id);
      if (row.status === 'CANCELLED') return row;
      await lockSchedules(tx, [row.scheduleId]);
      requireCancellable(row.status, row.startTime, await databaseNow(tx));
      await tx.appointment.update({
        where: { id },
        data: { status: 'CANCELLED' },
      });
      await tx.schedule.update({
        where: { id: row.scheduleId },
        data: { status: 'AVAILABLE' },
      });
      await this.audit.record(tx, {
        appointmentId: id,
        actorUserId: actor.id,
        action: 'CANCELLED',
        previousStatus: 'CONFIRMED',
        newStatus: 'CANCELLED',
        oldScheduleId: row.scheduleId,
        cancellationReason: input.reason,
      });
      return tx.appointment.findUniqueOrThrow({
        where: { id },
        select: appointmentSelect,
      });
    });
  }
  reschedule(
    actor: AuthPrincipal,
    id: string,
    input: RescheduleAppointmentDto,
  ) {
    return this.transaction(async (tx) => {
      const row = await lockAppointment(tx, actor, id);
      const slots = await lockSchedules(tx, [row.scheduleId, input.scheduleId]);
      const source = slots.find((slot) => slot.id === row.scheduleId)!;
      const target = slots.find((slot) => slot.id === input.scheduleId)!;
      if (source.doctorId !== target.doctorId)
        appointmentConflict(
          'RESCHEDULE_DOCTOR_MISMATCH',
          'Target schedule must belong to the same doctor',
        );
      await requireActiveParticipants(tx, row.patientId, source.doctorId);
      const now = await databaseNow(tx);
      requireReschedulable(row.status, row.startTime, now);
      requireBeforeStart(target.startTime, now);
      // Explicit no-op: same future slot keeps the appointment and audit intact.
      if (source.id === target.id) return row;
      await this.requireAvailable(tx, target.id, target.status);
      await this.requireNoOverlap(
        tx,
        row.patientId,
        target.startTime,
        target.endTime,
        id,
      );
      const rows = await tx.$queryRaw<
        { result: { id?: string; constraint?: string; sqlState?: string } }[]
      >`
        SELECT reschedule_appointment(${id}::uuid, ${target.id}::uuid) AS result`;
      appointmentWriteId(rows[0]?.result);
      await tx.schedule.update({
        where: { id: target.id },
        data: { status: 'BOOKED' },
      });
      await tx.schedule.update({
        where: { id: source.id },
        data: { status: 'AVAILABLE' },
      });
      await this.audit.record(tx, {
        appointmentId: id,
        actorUserId: actor.id,
        action: 'RESCHEDULED',
        previousStatus: 'CONFIRMED',
        newStatus: 'CONFIRMED',
        oldScheduleId: source.id,
        newScheduleId: target.id,
      });
      return tx.appointment.findUniqueOrThrow({
        where: { id },
        select: appointmentSelect,
      });
    });
  }
  setStatus(
    actor: AuthPrincipal,
    id: string,
    input: UpdateAppointmentStatusDto,
  ) {
    return this.transaction(async (tx) => {
      const row = await lockAppointment(tx, actor, id);
      if (row.status === input.status) return row;
      await lockSchedules(tx, [row.scheduleId]);
      requireAttendanceTransition(
        row.status,
        input.status,
        row.endTime,
        await databaseNow(tx),
      );
      await tx.appointment.update({
        where: { id },
        data: { status: input.status },
      });
      // Historical attendance keeps the slot BOOKED; cancellation alone frees it.
      await tx.schedule.update({
        where: { id: row.scheduleId },
        data: { status: 'BOOKED' },
      });
      await this.audit.record(tx, {
        appointmentId: id,
        actorUserId: actor.id,
        action: input.status,
        previousStatus: 'CONFIRMED',
        newStatus: input.status,
        oldScheduleId: row.scheduleId,
        newScheduleId: row.scheduleId,
      });
      return tx.appointment.findUniqueOrThrow({
        where: { id },
        select: appointmentSelect,
      });
    });
  }
  private transaction<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    return databaseTransaction(this.database.client, operation);
  }
  private async requireAvailable(
    tx: Prisma.TransactionClient,
    id: string,
    status: ScheduleStatus,
  ) {
    if (
      status !== 'AVAILABLE' ||
      (await tx.appointment.count({
        where: { scheduleId: id, status: 'CONFIRMED' },
      }))
    )
      appointmentConflict('SLOT_UNAVAILABLE', 'Schedule is unavailable');
  }
  private async requireNoOverlap(
    tx: Prisma.TransactionClient,
    patientId: string,
    start: Date,
    end: Date,
    excludeId?: string,
  ) {
    if (
      await tx.appointment.count({
        where: {
          id: excludeId ? { not: excludeId } : undefined,
          patientId,
          status: 'CONFIRMED',
          startTime: { lt: end },
          endTime: { gt: start },
        },
      })
    )
      appointmentConflict(
        'PATIENT_TIME_CONFLICT',
        'Patient already has an overlapping appointment',
      );
  }
}
