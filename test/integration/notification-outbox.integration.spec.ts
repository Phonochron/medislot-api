import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Pool } from 'pg';
import request from 'supertest';
import { AppointmentAuditService } from '../../src/modules/appointments/appointment-audit.service';
import { fixtures, integrationPool } from '../helpers/database-fixtures';
import { createDatabaseTestApp } from '../helpers/create-database-test-app';

describe('Notification intent with real appointment transactions', () => {
  let pool: Pool, app: NestExpressApplication;
  const secret = 'synthetic-notification-test-jwt-secret-with-32-characters';
  const signer = new JwtService({
    secret,
    signOptions: {
      issuer: 'medislot-api',
      audience: 'medislot-api',
      algorithm: 'HS256',
      expiresIn: 900,
    },
  });
  beforeAll(async () => {
    pool = integrationPool();
    app = await createDatabaseTestApp(secret);
  });
  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });
  const events = async (id: string) =>
    (
      await pool.query(
        "SELECT payload FROM notification_outbox WHERE payload->>'appointmentId'=$1 ORDER BY created_at,event_id",
        [id],
      )
    ).rows.map((row) => row.payload);
  const setup = async () => {
    const f = await fixtures(pool);
    const user = (
      await pool.query('SELECT user_id FROM patients WHERE id=$1', [
        f.patientId,
      ])
    ).rows[0].user_id as string;
    return { f, token: signer.sign({}, { subject: user }) };
  };
  const write = (
    token: string,
    method: 'post' | 'patch',
    path: string,
    body: object,
  ) =>
    request(app.getHttpServer())
      [method](`/api/v1/appointments${path}`)
      .auth(token, { type: 'bearer' })
      .send(body);
  it('booking/reschedule/cancel emit one minimal snapshot each and no-op requests emit none', async () => {
    const { f, token } = await setup();
    const source = await f.slot();
    const target = await f.slot('2035-01-02T10:00:00Z', '2035-01-02T10:30:00Z');
    const appointment = (
      await write(token, 'post', '', {
        scheduleId: source,
        reason: 'private reason never on broker',
      }).expect(201)
    ).body.data;
    await write(token, 'patch', `/${appointment.id}/reschedule`, {
      scheduleId: source,
    }).expect(200);
    await write(token, 'patch', `/${appointment.id}/reschedule`, {
      scheduleId: target,
    }).expect(200);
    await write(token, 'patch', `/${appointment.id}/cancellation`, {
      reason: 'private cancellation reason',
    }).expect(200);
    await write(token, 'patch', `/${appointment.id}/cancellation`, {
      reason: 'Repeated synthetic cancellation',
    }).expect(200);
    const rows = await events(appointment.id);
    expect(rows.map((row) => row.eventType)).toEqual([
      'appointment.created',
      'appointment.rescheduled',
      'appointment.cancelled',
    ]);
    expect(new Set(rows.map((row) => row.eventId)).size).toBe(3);
    expect(rows[0].payload.startTime).toContain('2035-01-01');
    expect(rows[1].payload.startTime).toContain('2035-01-02');
    expect(rows[2].payload.status).toBe('CANCELLED');
    expect(JSON.stringify(rows)).not.toContain('private');
    expect(JSON.stringify(rows)).not.toContain('email');
    expect(rows.every((row) => row.schemaVersion === 1)).toBe(true);
  });
  it('error after audit/outbox insert rolls back booking, schedule, audit and notification intent', async () => {
    const { f, token } = await setup();
    const slot = await f.slot();
    const audit = app.get(AppointmentAuditService),
      record = audit.record.bind(audit);
    let eventId: string | undefined;
    const spy = jest
      .spyOn(audit, 'record')
      .mockImplementationOnce(async (tx, data) => {
        const row = await record(tx, data);
        eventId = row.id;
        throw new Error('Synthetic failure after outbox trigger');
      });
    try {
      await write(token, 'post', '', { scheduleId: slot }).expect(500);
    } finally {
      spy.mockRestore();
    }
    expect(eventId).toBeDefined();
    expect(
      (
        await pool.query(
          'SELECT 1 FROM notification_outbox WHERE event_id=$1',
          [eventId],
        )
      ).rowCount,
    ).toBe(0);
    expect(
      (
        await pool.query('SELECT 1 FROM appointment_audits WHERE id=$1', [
          eventId,
        ])
      ).rowCount,
    ).toBe(0);
    expect(
      (
        await pool.query('SELECT 1 FROM appointments WHERE schedule_id=$1', [
          slot,
        ])
      ).rowCount,
    ).toBe(0);
    expect(
      (await pool.query('SELECT status FROM schedules WHERE id=$1', [slot]))
        .rows[0].status,
    ).toBe('AVAILABLE');
  });
  it('retry after a transient failure persists one event instead of duplicating the first attempt', async () => {
    const { f, token } = await setup();
    const slot = await f.slot();
    const audit = app.get(AppointmentAuditService),
      record = audit.record.bind(audit);
    const spy = jest
      .spyOn(audit, 'record')
      .mockImplementationOnce(async (tx, data) => {
        await record(tx, data);
        throw Object.assign(new Error('Synthetic deadlock'), { code: '40P01' });
      });
    let id: string;
    try {
      id = (await write(token, 'post', '', { scheduleId: slot }).expect(201))
        .body.data.id;
    } finally {
      spy.mockRestore();
    }
    expect(await events(id!)).toHaveLength(1);
    expect(
      (
        await pool.query(
          'SELECT count(*)::int AS count FROM appointment_audits WHERE appointment_id=$1',
          [id!],
        )
      ).rows[0].count,
    ).toBe(1);
  });
  it.each(['COMPLETED', 'NO_SHOW'])(
    'attendance %s emits a single event, including repeated status requests',
    async (status) => {
      const f = await fixtures(pool);
      const admin = signer.sign({}, { subject: await f.user('ADMIN') });
      const slot = await f.slot('2020-01-01T10:00:00Z', '2020-01-01T10:30:00Z');
      const row = await f.appointment(slot);
      await write(admin, 'patch', `/${row.id}/status`, { status }).expect(200);
      await write(admin, 'patch', `/${row.id}/status`, { status }).expect(200);
      const rows = await events(row.id);
      expect(rows).toHaveLength(1);
      expect(rows[0].eventType).toBe(`appointment.${status.toLowerCase()}`);
    },
  );
});
