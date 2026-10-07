import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthPrincipal } from '../../common/auth/access';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { databaseOperation } from '../../infrastructure/database/database-operation';
import { databaseConflict } from '../../infrastructure/database/database-error';
import { CreateAppointmentDto, CancelAppointmentDto } from './appointments.dto';
import { appointmentScope, appointmentSelect } from './appointment.select';
import {
  appointmentConflict,
  requireBeforeStart,
  requireCancellable,
} from './appointment.rules';
import { AppointmentAuditService } from './appointment-audit.service';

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
        select: { id: true, userId: true },
      });
      if (!patient) throw new NotFoundException();
      const slot = await this.lockSlot(tx, input.scheduleId);
      const doctor = await tx.doctor.findUniqueOrThrow({
        where: { id: slot.doctorId },
        select: { userId: true },
      });
      // SHARE blocks concurrent deactivation (KEY SHARE would not). Stable order
      // avoids cross-participant account lock cycles. No Patient row lock needed.
      const accounts = await tx.$queryRaw<{ is_active: boolean }[]>`
        SELECT is_active FROM users WHERE id IN (${patient.userId}::uuid, ${doctor.userId}::uuid)
        ORDER BY id FOR SHARE`;
      if (accounts.length !== 2 || accounts.some((row) => !row.is_active))
        appointmentConflict(
          'PARTICIPANT_INACTIVE',
          'Appointment participants must be active',
        );
      requireBeforeStart(slot.startTime, await this.now(tx));
      if (
        slot.status !== 'AVAILABLE' ||
        (await tx.appointment.count({
          where: { scheduleId: slot.id, status: 'CONFIRMED' },
        }))
      )
        appointmentConflict('SLOT_UNAVAILABLE', 'Schedule is unavailable');
      if (
        await tx.appointment.count({
          where: {
            patientId: patient.id,
            status: 'CONFIRMED',
            startTime: { lt: slot.endTime },
            endTime: { gt: slot.startTime },
          },
        })
      )
        appointmentConflict(
          'PATIENT_TIME_CONFLICT',
          'Patient already has an overlapping appointment',
        );
      const rows = await tx.$queryRaw<
        { result: { id?: string; constraint?: string; sqlState?: string } }[]
      >`
        SELECT create_appointment(${patient.id}::uuid, ${slot.id}::uuid, ${input.reason ?? null}::text) AS result`;
      const result = rows[0]?.result;
      if (result?.constraint)
        throw databaseConflict(result) ?? new InternalServerErrorException();
      if (!result?.id) throw new InternalServerErrorException();
      await tx.schedule.update({
        where: { id: slot.id },
        data: { status: 'BOOKED' },
      });
      await this.audit.record(tx, {
        appointmentId: result.id,
        actorUserId: actor.id,
        action: 'CREATED',
        newStatus: 'CONFIRMED',
        newScheduleId: slot.id,
      });
      return tx.appointment.findUniqueOrThrow({
        where: { id: result.id },
        select: appointmentSelect,
      });
    });
  }
  cancel(actor: AuthPrincipal, id: string, input: CancelAppointmentDto) {
    return this.transaction(async (tx) => {
      // Existing mutations always lock appointment before schedule. Scoping is
      // checked before acquiring the lock, and checked again after waiting.
      const visible = await tx.appointment.findFirst({
        where: { id, ...appointmentScope(actor) },
        select: { id: true },
      });
      if (!visible) throw new NotFoundException();
      await tx.$queryRaw`SELECT id FROM appointments WHERE id=${id}::uuid FOR UPDATE`;
      const row = await tx.appointment.findFirst({
        where: { id, ...appointmentScope(actor) },
        select: appointmentSelect,
      });
      if (!row) throw new NotFoundException();
      if (row.status === 'CANCELLED') return row;
      await this.lockSlot(tx, row.scheduleId);
      requireCancellable(row.status, row.startTime, await this.now(tx));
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
  private transaction<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    return databaseOperation(() =>
      this.database.client.$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        maxWait: 5000,
        timeout: 20000,
      }),
    );
  }
  private async lockSlot(tx: Prisma.TransactionClient, id: string) {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM schedules WHERE id=${id}::uuid FOR UPDATE`;
    if (!rows.length) throw new NotFoundException();
    return tx.schedule.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        doctorId: true,
        startTime: true,
        endTime: true,
        status: true,
      },
    });
  }
  private async now(tx: Prisma.TransactionClient) {
    // Evaluated after waiting for locks; transaction-start NOW() could be stale.
    const rows = await tx.$queryRaw<
      { now: Date }[]
    >`SELECT clock_timestamp() AS now`;
    const now = rows[0]?.now;
    if (!now) throw new InternalServerErrorException();
    return now;
  }
}
