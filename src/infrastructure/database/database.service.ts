import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import type { Environment } from '../../config/environment';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  readonly client: PrismaClient;

  constructor(config: ConfigService<Environment, true>) {
    const url = new URL(config.get('DATABASE_URL', { infer: true }));
    url.searchParams.set('connect_timeout', '2');
    url.searchParams.set('pool_timeout', '2');
    this.client = new PrismaClient({
      datasources: { db: { url: url.toString() } },
    });
  }

  async available(): Promise<boolean> {
    try {
      const result = await this.client.$queryRaw<{ ready: boolean }[]>`
        SELECT
          to_regclass('public.appointments') IS NOT NULL
          AND to_regprocedure('public.write_schedule(text,uuid,uuid,timestamptz,timestamptz,schedule_status)') IS NOT NULL
          AND to_regclass('public.appointment_audits') IS NOT NULL
          AND to_regclass('public.notification_outbox') IS NOT NULL
          AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='appointment_notification_outbox'
            AND tgrelid=to_regclass('public.appointment_audits') AND tgenabled='O')
          AND to_regprocedure('public.create_appointment(uuid,uuid,text)') IS NOT NULL
          AND to_regprocedure('public.reschedule_appointment(uuid,uuid)') IS NOT NULL
          AND to_regclass('public.appointments_one_active_per_schedule') IS NOT NULL
          AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'appointments_patient_no_overlap'
            AND conrelid = to_regclass('public.appointments'))
          AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'schedules_doctor_no_overlap'
            AND conrelid = to_regclass('public.schedules')) AS ready
      `;
      return result[0]?.ready === true;
    } catch {
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}
