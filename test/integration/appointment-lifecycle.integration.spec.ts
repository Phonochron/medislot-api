import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { JwtService } from '@nestjs/jwt';
import { Pool } from 'pg';
import request from 'supertest';
import { readFileSync } from 'node:fs';
import { fixtures, integrationPool } from '../helpers/database-fixtures';
import { createDatabaseTestApp } from '../helpers/create-database-test-app';
import { AppointmentAuditService } from '../../src/modules/appointments/appointment-audit.service';
import { DatabaseService } from '../../src/infrastructure/database/database.service';
import {
  withTransactionRetry,
  isTransientTransactionError,
} from '../../src/infrastructure/database/transaction-retry';

const prefix = '/api/v1/appointments';
const secret = 'synthetic-lifecycle-test-secret-with-32-characters';
const signer = new JwtService({
  secret,
  signOptions: {
    issuer: 'medislot-api',
    audience: 'medislot-api',
    algorithm: 'HS256',
    expiresIn: 900,
  },
});

describe('Reschedule and lifecycle HTTP with PostgreSQL runtime role', () => {
  let app: NestExpressApplication,
    pool: Pool,
    f: Awaited<ReturnType<typeof fixtures>>;
  let patient: string,
    doctor: string,
    admin: string,
    otherPatient: string,
    otherDoctor: string;
  let otherDoctorId: string;
  let day = 0;
  const http = () => request(app.getHttpServer());
  const tokenFor = async (table: 'patients' | 'doctors', id: string) =>
    signer.sign(
      {},
      {
        subject: (
          await pool.query(`SELECT user_id FROM ${table} WHERE id=$1`, [id])
        ).rows[0].user_id,
      },
    );
  const book = (scheduleId: string, token = patient) =>
    http()
      .post(prefix)
      .auth(token, { type: 'bearer' })
      .send({ scheduleId, reason: 'Synthetic consultation' });
  const move = (id: string, scheduleId: string, token = patient) =>
    http()
      .patch(`${prefix}/${id}/reschedule`)
      .auth(token, { type: 'bearer' })
      .send({ scheduleId });
  const status = (id: string, value: string, token = doctor) =>
    http()
      .patch(`${prefix}/${id}/status`)
      .auth(token, { type: 'bearer' })
      .send({ status: value });
  const cancel = (id: string, token = patient) =>
    http()
      .patch(`${prefix}/${id}/cancellation`)
      .auth(token, { type: 'bearer' })
      .send({ reason: 'Synthetic cancellation' });
  const detail = async (id: string) =>
    (
      await http()
        .get(`${prefix}/${id}`)
        .auth(admin, { type: 'bearer' })
        .expect(200)
    ).body.data;
  const pair = async () => {
    const start = new Date(Date.UTC(2040, 0, ++day, 10));
    const end = new Date(start.getTime() + 1800000);
    const targetStart = new Date(start.getTime() + 3600000),
      targetEnd = new Date(start.getTime() + 5400000);
    const source = await f.slot(start.toISOString(), end.toISOString());
    const target = await f.slot(
      targetStart.toISOString(),
      targetEnd.toISOString(),
    );
    const row = (await book(source).expect(201)).body.data;
    return { source, target, row, start, end, targetStart, targetEnd };
  };
  const slotState = async (id: string) =>
    (
      await pool.query(
        `SELECT s.status,
    (SELECT count(*)::int FROM appointments WHERE schedule_id=s.id AND status='CONFIRMED') AS active
    FROM schedules s WHERE id=$1`,
        [id],
      )
    ).rows[0];
  const audits = async (id: string) =>
    (
      await pool.query(
        'SELECT * FROM appointment_audits WHERE appointment_id=$1 ORDER BY created_at,id',
        [id],
      )
    ).rows;
  const snapshot = async (id: string, slots: string[]) => ({
    appointment: await detail(id),
    slots: (
      await pool.query(
        'SELECT * FROM schedules WHERE id=ANY($1::uuid[]) ORDER BY id',
        [slots],
      )
    ).rows,
    audits: await audits(id),
  });
  const terminalFixture = async () => {
    const d = await f.doctor(),
      p = await f.patient();
    const slot = await f.slot(
      '2020-01-01T10:00:00Z',
      '2020-01-01T10:30:00Z',
      d,
    );
    const appointment = await f.appointment(slot, p);
    await pool.query("UPDATE schedules SET status='BOOKED' WHERE id=$1", [
      slot,
    ]);
    return {
      slot,
      id: appointment.id as string,
      doctor: await tokenFor('doctors', d),
    };
  };
  const waitForBlocker = async (pid: number) => {
    for (let i = 0; i < 300; i++) {
      if (
        (
          await pool.query(
            'SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))) AS blocked',
            [pid],
          )
        ).rows[0].blocked
      )
        return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error('Expected HTTP transaction to wait for row lock');
  };
  beforeAll(async () => {
    pool = integrationPool();
    f = await fixtures(pool);
    app = await createDatabaseTestApp(secret);
    patient = await tokenFor('patients', f.patientId);
    doctor = await tokenFor('doctors', f.doctorId);
    admin = signer.sign({}, { subject: await f.user('ADMIN') });
    otherPatient = await tokenFor('patients', await f.patient());
    otherDoctorId = await f.doctor();
    otherDoctor = await tokenFor('doctors', otherDoctorId);
  }, 60000);
  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });

  it("returns only the patient's nearest future confirmed appointment", async () => {
    const isolated = await fixtures(pool);
    const owner = await tokenFor('patients', isolated.patientId);
    const outsider = await tokenFor('patients', await isolated.patient());
    await http().get(`${prefix}/me/next`).expect(401);
    await http()
      .get(`${prefix}/me/next`)
      .auth(doctor, { type: 'bearer' })
      .expect(403);
    const empty = await http()
      .get(`${prefix}/me/next`)
      .auth(owner, { type: 'bearer' })
      .expect(200);
    expect(empty.body.data.appointment).toBeNull();
    const later = await isolated.slot(
      '2045-01-01T10:00:00Z',
      '2045-01-01T10:30:00Z',
    );
    const nearer = await isolated.slot(
      '2044-01-01T10:00:00Z',
      '2044-01-01T10:30:00Z',
    );
    const past = await isolated.slot(
      '2020-01-01T10:00:00Z',
      '2020-01-01T10:30:00Z',
    );
    await isolated.appointment(later);
    const expected = await isolated.appointment(nearer);
    await isolated.appointment(past);
    const result = await http()
      .get(`${prefix}/me/next`)
      .auth(owner, { type: 'bearer' })
      .expect(200);
    expect(result.body.data.appointment.id).toBe(expected.id);
    const other = await http()
      .get(`${prefix}/me/next`)
      .auth(outsider, { type: 'bearer' })
      .expect(200);
    expect(other.body.data.appointment).toBeNull();
    await pool.query("UPDATE appointments SET status='CANCELLED' WHERE id=$1", [
      expected.id,
    ]);
    const after = await http()
      .get(`${prefix}/me/next`)
      .auth(owner, { type: 'bearer' })
      .expect(200);
    expect(after.body.data.appointment.scheduleId).toBe(later);
  });

  it('reschedules atomically with new snapshot, preserved identity/reason and old/new audit', async () => {
    const p = await pair();
    const moved = await move(p.row.id, p.target).expect(200);
    expect(moved.body.data).toMatchObject({
      id: p.row.id,
      patientId: p.row.patientId,
      reason: p.row.reason,
      status: 'CONFIRMED',
      scheduleId: p.target,
      startTime: p.targetStart.toISOString(),
      endTime: p.targetEnd.toISOString(),
      createdAt: p.row.createdAt,
    });
    expect(await slotState(p.source)).toEqual({
      status: 'AVAILABLE',
      active: 0,
    });
    expect(await slotState(p.target)).toEqual({ status: 'BOOKED', active: 1 });
    const history = await audits(p.row.id);
    expect(history).toHaveLength(2);
    expect(history[1]).toMatchObject({
      action: 'RESCHEDULED',
      actor_user_id: signer.decode(patient).sub,
      previous_status: 'CONFIRMED',
      new_status: 'CONFIRMED',
      old_schedule_id: p.source,
      new_schedule_id: p.target,
    });
    const attempt = await http()
      .patch(`/api/v1/schedules/${p.source}`)
      .auth(doctor, { type: 'bearer' })
      .send({
        startTime: '2049-01-01T10:00:00Z',
        endTime: '2049-01-01T10:30:00Z',
      })
      .expect(409);
    expect(attempt.body.code).toBe('SCHEDULE_HAS_HISTORY');
    expect(
      (
        await http()
          .delete(`/api/v1/schedules/${p.source}`)
          .auth(admin, { type: 'bearer' })
          .expect(409)
      ).body.code,
    ).toBe('SCHEDULE_HAS_HISTORY');
    const rebooked = await book(p.source, otherPatient).expect(201);
    expect(rebooked.body.data.id).not.toBe(p.row.id);
  });
  it('supports admin reschedule and same-slot no-op without duplicate audit', async () => {
    const p = await pair();
    const before = await snapshot(p.row.id, [p.source, p.target]);
    await move(p.row.id, p.source).expect(200);
    expect(await snapshot(p.row.id, [p.source, p.target])).toEqual(before);
    await move(p.row.id, p.target, admin).expect(200);
    const after = await snapshot(p.row.id, [p.source, p.target]);
    await move(p.row.id, p.target, admin).expect(200);
    expect(await snapshot(p.row.id, [p.source, p.target])).toEqual(after);
  });
  it('enforces reschedule ownership, role and payload whitelist', async () => {
    const p = await pair();
    await move(p.row.id, p.target, doctor).expect(403);
    await move(p.row.id, p.target, otherDoctor).expect(403);
    await move(p.row.id, p.target, otherPatient).expect(404);
    await move('00000000-0000-4000-8000-000000000001', p.target).expect(404);
    await move(p.row.id, '00000000-0000-4000-8000-000000000001').expect(404);
    for (const body of [
      {},
      { scheduleId: 'invalid' },
      { scheduleId: null },
      { scheduleId: p.target, doctorId: f.doctorId },
      { scheduleId: p.target, startTime: '2040-01-01T00:00:00Z' },
    ])
      await http()
        .patch(`${prefix}/${p.row.id}/reschedule`)
        .auth(patient, { type: 'bearer' })
        .send(body)
        .expect(400);
    await http()
      .patch(`${prefix}/${p.row.id}/reschedule`)
      .send({ scheduleId: p.target })
      .expect(401);
  });
  it.each([
    'BOOKED',
    'UNAVAILABLE',
    'different doctor',
    'past target',
    'patient overlap',
  ])('rolls back completely when target is %s', async (mode) => {
    const p = await pair();
    let target = p.target;
    if (mode === 'BOOKED') await book(target, otherPatient).expect(201);
    if (mode === 'UNAVAILABLE')
      await pool.query(
        "UPDATE schedules SET status='UNAVAILABLE' WHERE id=$1",
        [target],
      );
    if (mode === 'different doctor')
      target = await f.slot(
        p.targetStart.toISOString(),
        p.targetEnd.toISOString(),
        await f.doctor(),
      );
    if (mode === 'past target')
      target = await f.slot('2020-01-01T10:00:00Z', '2020-01-01T10:30:00Z');
    if (mode === 'patient overlap') {
      const collision = await f.slot(
        p.targetStart.toISOString(),
        p.targetEnd.toISOString(),
        await f.doctor(),
      );
      await book(collision).expect(201);
    }
    const before = await snapshot(p.row.id, [p.source, target]);
    const response = await move(p.row.id, target).expect(409);
    expect(response.body.code).toBe(
      mode === 'different doctor'
        ? 'RESCHEDULE_DOCTOR_MISMATCH'
        : mode === 'past target'
          ? 'APPOINTMENT_TIME_RESTRICTION'
          : mode === 'patient overlap'
            ? 'PATIENT_TIME_CONFLICT'
            : 'SLOT_UNAVAILABLE',
    );
    expect(await snapshot(p.row.id, [p.source, target])).toEqual(before);
  });
  it('rejects rescheduling cancelled and started appointments', async () => {
    const p = await pair();
    await cancel(p.row.id).expect(200);
    expect((await move(p.row.id, p.target).expect(409)).body.code).toBe(
      'INVALID_STATE_TRANSITION',
    );
    const past = await terminalFixture();
    const target = await f.slot(
      ...(['2045-01-01T10:00:00Z', '2045-01-01T10:30:00Z'] as const),
      (await detail(past.id)).schedule.doctorId,
    );
    expect((await move(past.id, target, admin).expect(409)).body.code).toBe(
      'APPOINTMENT_TIME_RESTRICTION',
    );
  });
  it.each(['doctor', 'patient'])(
    'rejects inactive %s on reschedule without changing history',
    async (participant) => {
      const local = await fixtures(pool);
      const source = await local.slot(),
        target = await local.slot(
          '2035-01-01T11:00:00Z',
          '2035-01-01T11:30:00Z',
        );
      const owner = await tokenFor('patients', local.patientId);
      const booked = (await book(source, owner).expect(201)).body.data;
      const table = participant === 'doctor' ? 'doctors' : 'patients',
        id = participant === 'doctor' ? local.doctorId : local.patientId;
      await pool.query(
        `UPDATE users SET is_active=false WHERE id=(SELECT user_id FROM ${table} WHERE id=$1)`,
        [id],
      );
      const before = await snapshot(booked.id, [source, target]);
      expect((await move(booked.id, target, admin).expect(409)).body.code).toBe(
        'PARTICIPANT_INACTIVE',
      );
      expect(await snapshot(booked.id, [source, target])).toEqual(before);
    },
  );
  it.each(['COMPLETED', 'NO_SHOW'])(
    'records %s after end, keeps BOOKED, and repeats idempotently',
    async (value) => {
      const past = await terminalFixture();
      const token = value === 'COMPLETED' ? past.doctor : admin;
      const changed = await status(past.id, value, token).expect(200);
      expect(changed.body.data.status).toBe(value);
      expect(await slotState(past.slot)).toEqual({
        status: 'BOOKED',
        active: 0,
      });
      const history = await audits(past.id);
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({
        action: value,
        previous_status: 'CONFIRMED',
        new_status: value,
        old_schedule_id: past.slot,
        new_schedule_id: past.slot,
        actor_user_id: signer.decode(token).sub,
      });
      const before = await snapshot(past.id, [past.slot]);
      await status(past.id, value, admin).expect(200);
      expect(await snapshot(past.id, [past.slot])).toEqual(before);
      expect(
        (
          await status(
            past.id,
            value === 'COMPLETED' ? 'NO_SHOW' : 'COMPLETED',
            admin,
          ).expect(409)
        ).body.code,
      ).toBe('INVALID_STATE_TRANSITION');
      expect((await cancel(past.id, admin).expect(409)).body.code).toBe(
        'INVALID_STATE_TRANSITION',
      );
      const target = await f.slot(
        '2046-01-01T10:00:00Z',
        '2046-01-01T10:30:00Z',
        changed.body.data.schedule.doctorId,
      );
      expect((await move(past.id, target, admin).expect(409)).body.code).toBe(
        'INVALID_STATE_TRANSITION',
      );
      expect(await snapshot(past.id, [past.slot])).toEqual(before);
    },
  );
  it('rejects early status, patient role, unrelated doctor and invalid states/fields', async () => {
    const p = await pair();
    const before = await snapshot(p.row.id, [p.source]);
    expect((await status(p.row.id, 'COMPLETED').expect(409)).body.code).toBe(
      'APPOINTMENT_TIME_RESTRICTION',
    );
    await status(p.row.id, 'NO_SHOW', patient).expect(403);
    await status(p.row.id, 'NO_SHOW', otherDoctor).expect(404);
    for (const value of ['CONFIRMED', 'CANCELLED', 'INVALID'])
      await status(p.row.id, value, admin).expect(400);
    await http()
      .patch(`${prefix}/${p.row.id}/status`)
      .auth(admin, { type: 'bearer' })
      .send({ status: 'COMPLETED', scheduleId: p.target })
      .expect(400);
    await http()
      .patch(`${prefix}/${p.row.id}/status`)
      .auth(admin, { type: 'bearer' })
      .send({ status: null })
      .expect(400);
    expect(await snapshot(p.row.id, [p.source])).toEqual(before);
  });
  it.each(['reschedule', 'status'])(
    'rolls back %s and its audit on persistence failure',
    async (operation) => {
      const p = operation === 'reschedule' ? await pair() : undefined;
      const past = p ? undefined : await terminalFixture();
      const id = p?.row.id ?? past!.id;
      const slots = p ? [p.source, p.target] : [past!.slot];
      const before = await snapshot(id, slots);
      const audit = app.get(AppointmentAuditService),
        record = audit.record.bind(audit);
      const spy = jest
        .spyOn(audit, 'record')
        .mockImplementationOnce(async (tx, data) => {
          await record(tx, data);
          throw new Error('Synthetic persistence failure');
        });
      try {
        await (p ? move(id, p.target) : status(id, 'COMPLETED', admin)).expect(
          500,
        );
      } finally {
        spy.mockRestore();
      }
      expect(await snapshot(id, slots)).toEqual(before);
    },
  );
  it('two moves to the same target produce one move and one no-op', async () => {
    const p = await pair();
    const results = await Promise.all([
      move(p.row.id, p.target),
      move(p.row.id, p.target, admin),
    ]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(await audits(p.row.id)).toHaveLength(2);
    expect(await slotState(p.source)).toEqual({
      status: 'AVAILABLE',
      active: 0,
    });
    expect(await slotState(p.target)).toEqual({ status: 'BOOKED', active: 1 });
  });
  it('target booking racing reschedule gives one winner with complete rollback for the loser', async () => {
    const p = await pair();
    const results = await Promise.all([
      move(p.row.id, p.target),
      book(p.target, otherPatient),
    ]);
    if (results[0].status === 200) {
      expect(results[1].status).toBe(409);
      expect(results[1].body.code).toBe('SLOT_UNAVAILABLE');
      expect(await slotState(p.source)).toEqual({
        status: 'AVAILABLE',
        active: 0,
      });
      expect(await audits(p.row.id)).toHaveLength(2);
    } else {
      expect(results[0].status).toBe(409);
      expect(results[0].body.code).toBe('SLOT_UNAVAILABLE');
      expect(results[1].status).toBe(201);
      expect(await slotState(p.source)).toEqual({
        status: 'BOOKED',
        active: 1,
      });
      expect(await audits(p.row.id)).toHaveLength(1);
    }
    expect(await slotState(p.target)).toEqual({ status: 'BOOKED', active: 1 });
  });
  it('reschedule racing cancellation cancels the current slot and preserves audit ordering', async () => {
    const p = await pair();
    const results = await Promise.all([
      move(p.row.id, p.target),
      cancel(p.row.id),
    ]);
    expect(results[1].status).toBe(200);
    expect([200, 409]).toContain(results[0].status);
    if (results[0].status === 409)
      expect(results[0].body.code).toBe('INVALID_STATE_TRANSITION');
    expect((await detail(p.row.id)).status).toBe('CANCELLED');
    expect(await slotState(p.source)).toEqual({
      status: 'AVAILABLE',
      active: 0,
    });
    expect(await slotState(p.target)).toEqual({
      status: 'AVAILABLE',
      active: 0,
    });
    expect(await audits(p.row.id)).toHaveLength(
      results[0].status === 200 ? 3 : 2,
    );
  });
  it('reschedule and an overlapping booking for the same patient preserve the exclusion invariant', async () => {
    const p = await pair();
    const collision = await f.slot(
      p.targetStart.toISOString(),
      p.targetEnd.toISOString(),
      await f.doctor(),
    );
    const results = await Promise.all([
      move(p.row.id, p.target),
      book(collision),
    ]);
    expect(results.filter((r) => r.status === 409)).toHaveLength(1);
    expect(results.find((r) => r.status === 409)?.body.code).toBe(
      'PATIENT_TIME_CONFLICT',
    );
    expect(
      results.filter((r) => r.status === 200 || r.status === 201),
    ).toHaveLength(1);
    const count = (
      await pool.query(
        "SELECT count(*)::int AS n FROM appointments WHERE patient_id=$1 AND status='CONFIRMED' AND start_time<$3 AND end_time>$2",
        [f.patientId, p.targetStart, p.targetEnd],
      )
    ).rows[0].n;
    expect(count).toBe(1);
  });
  it('cross-slot swaps use ordered locks and return business conflicts', async () => {
    const p = await pair();
    const second = (await book(p.target, otherPatient).expect(201)).body.data;
    const results = await Promise.all([
      move(p.row.id, p.target),
      move(second.id, p.source, otherPatient),
    ]);
    expect(results.map((r) => r.status)).toEqual([409, 409]);
    for (const r of results) expect(r.body.code).toBe('SLOT_UNAVAILABLE');
    expect(await slotState(p.source)).toEqual({ status: 'BOOKED', active: 1 });
    expect(await slotState(p.target)).toEqual({ status: 'BOOKED', active: 1 });
  });
  it('concurrent opposing terminal statuses commit one transition', async () => {
    const past = await terminalFixture();
    const results = await Promise.all([
      status(past.id, 'COMPLETED', past.doctor),
      status(past.id, 'NO_SHOW', admin),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409)?.body.code).toBe(
      'INVALID_STATE_TRANSITION',
    );
    expect(await audits(past.id)).toHaveLength(1);
    expect(await slotState(past.slot)).toEqual({ status: 'BOOKED', active: 0 });
  });
  it('reschedule racing a schedule closure sees the committed availability', async () => {
    const p = await pair();
    const blocker = await pool.connect();
    let pending: Promise<request.Response> | undefined;
    try {
      await blocker.query('BEGIN');
      const pid = (await blocker.query('SELECT pg_backend_pid() AS pid'))
        .rows[0].pid;
      await blocker.query(
        "UPDATE schedules SET status='UNAVAILABLE' WHERE id=$1",
        [p.target],
      );
      pending = move(p.row.id, p.target).then((r) => r);
      await waitForBlocker(pid);
      await blocker.query('COMMIT');
      const response = await pending;
      expect(response.status).toBe(409);
      expect(response.body.code).toBe('SLOT_UNAVAILABLE');
      expect((await detail(p.row.id)).scheduleId).toBe(p.source);
      expect(await audits(p.row.id)).toHaveLength(1);
    } finally {
      await blocker.query('ROLLBACK');
      blocker.release();
      await pending;
    }
  });
  it('retries a failed reschedule transaction without duplicate audit or partial slot state', async () => {
    const p = await pair();
    const audit = app.get(AppointmentAuditService),
      record = audit.record.bind(audit);
    const spy = jest
      .spyOn(audit, 'record')
      .mockImplementationOnce(async (tx, data) => {
        await record(tx, data);
        await tx.$executeRaw`DO $$ BEGIN RAISE EXCEPTION 'synthetic serialization failure' USING ERRCODE='40001'; END $$`;
        throw new Error('Expected PostgreSQL exception');
      });
    try {
      await move(p.row.id, p.target).expect(200);
      expect(spy).toHaveBeenCalledTimes(2);
    } finally {
      spy.mockRestore();
    }
    expect(await audits(p.row.id)).toHaveLength(2);
    expect(await slotState(p.source)).toEqual({
      status: 'AVAILABLE',
      active: 0,
    });
    expect(await slotState(p.target)).toEqual({ status: 'BOOKED', active: 1 });
  });
  it('exhausts exactly three attempts with stable sanitized 503 and complete rollback', async () => {
    const p = await pair(),
      before = await snapshot(p.row.id, [p.source, p.target]);
    const audit = app.get(AppointmentAuditService),
      record = audit.record.bind(audit);
    const spy = jest
      .spyOn(audit, 'record')
      .mockImplementation(async (tx, data) => {
        await record(tx, data);
        await tx.$executeRaw`DO $$ BEGIN RAISE EXCEPTION 'synthetic deadlock' USING ERRCODE='40P01'; END $$`;
        throw new Error('Expected PostgreSQL exception');
      });
    try {
      const response = await move(p.row.id, p.target).expect(503);
      expect(response.body.code).toBe('TRANSACTION_RETRY_EXHAUSTED');
      expect(JSON.stringify(response.body)).not.toContain('synthetic deadlock');
      expect(spy).toHaveBeenCalledTimes(3);
    } finally {
      spy.mockRestore();
    }
    expect(await snapshot(p.row.id, [p.source, p.target])).toEqual(before);
  });
  it('retries an actual PostgreSQL repeatable-read serialization conflict', async () => {
    const p = await pair();
    const client = app.get(DatabaseService).client;
    let attempts = 0;
    await withTransactionRetry(() =>
      client.$transaction(async (tx) => {
        await tx.$executeRaw`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ`;
        await tx.$queryRaw`SELECT status FROM schedules WHERE id=${p.target}::uuid`;
        if (++attempts === 1)
          await pool.query(
            'UPDATE schedules SET updated_at=clock_timestamp() WHERE id=$1',
            [p.target],
          );
        await tx.$executeRaw`UPDATE schedules SET updated_at=clock_timestamp() WHERE id=${p.target}::uuid`;
      }),
    );
    expect(attempts).toBe(2);
    expect(await slotState(p.source)).toEqual({ status: 'BOOKED', active: 1 });
  });
  it('structured reschedule SQL reports constraint failures without losing the original booking', async () => {
    const p = await pair();
    await book(p.target, otherPatient).expect(201);
    const before = await snapshot(p.row.id, [p.source, p.target]);
    const rows = await app.get(DatabaseService).client.$queryRaw<
      { result: { constraint: string } }[]
    >`SELECT reschedule_appointment(${p.row.id}::uuid,${p.target}::uuid) AS result`;
    expect(rows[0]?.result.constraint).toBe(
      'appointments_one_active_per_schedule',
    );
    expect(await snapshot(p.row.id, [p.source, p.target])).toEqual(before);
  });
  it('retries the victim of a real PostgreSQL deadlock between two transactions', async () => {
    const p = await pair(),
      client = app.get(DatabaseService).client;
    let release!: () => void,
      arrivals = 0,
      attempts = 0,
      transientFailures = 0;
    const ready = new Promise<void>((resolve) => {
      release = resolve;
    });
    const worker = (first: string, second: string) => {
      let localAttempts = 0;
      return withTransactionRetry(async () => {
        attempts++;
        localAttempts++;
        try {
          await client.$transaction(
            async (tx) => {
              await tx.$queryRaw`SELECT id FROM schedules WHERE id=${first}::uuid FOR UPDATE`;
              if (localAttempts === 1) {
                if (++arrivals === 2) release();
                await ready;
              }
              // Deliberate reverse ordering only in this isolated test forces a
              // real lock cycle. Production mutations always use ordered locks.
              await tx.$queryRaw`SELECT id FROM schedules WHERE id=${second}::uuid FOR UPDATE`;
              await tx.$executeRaw`UPDATE schedules SET updated_at=clock_timestamp() WHERE id=${first}::uuid`;
            },
            { timeout: 10000 },
          );
        } catch (error) {
          expect(isTransientTransactionError(error)).toBe(true);
          transientFailures++;
          throw error;
        }
      });
    };
    await Promise.all([worker(p.source, p.target), worker(p.target, p.source)]);
    expect(attempts).toBe(3);
    expect(transientFailures).toBe(1);
    expect(await slotState(p.source)).toEqual({ status: 'BOOKED', active: 1 });
    expect(await slotState(p.target)).toEqual({
      status: 'AVAILABLE',
      active: 0,
    });
  });
  it('reconciliation accepts terminal history and moved appointment occupancy', async () => {
    const p = await pair();
    await move(p.row.id, p.target).expect(200);
    const past = await terminalFixture();
    await status(past.id, 'COMPLETED', admin).expect(200);
    const drifts = (
      await pool.query(
        readFileSync('docs/operations/appointment-reconciliation.sql', 'utf8'),
      )
    ).rows;
    expect(
      drifts.filter((row) => [p.source, p.target, past.slot].includes(row.id)),
    ).toEqual([]);
  });
  it.each(['source', 'target'])(
    'rejects reschedule after waiting across the %s cutoff',
    async (cutoff) => {
      const local = await fixtures(pool),
        now = (await pool.query('SELECT clock_timestamp() AS now')).rows[0]
          .now as Date;
      const imminent = new Date(now.getTime() + 4000),
        tomorrow = new Date(now.getTime() + 86400000);
      const sourceStart = cutoff === 'source' ? imminent : tomorrow,
        targetStart = cutoff === 'target' ? imminent : tomorrow;
      const source = await local.slot(
        sourceStart.toISOString(),
        new Date(sourceStart.getTime() + 1800000).toISOString(),
      );
      const target = await local.slot(
        targetStart.toISOString(),
        new Date(targetStart.getTime() + 1800000).toISOString(),
      );
      const token = await tokenFor('patients', local.patientId),
        row = (await book(source, token).expect(201)).body.data;
      const before = await snapshot(row.id, [source, target]);
      const blocker = await pool.connect();
      let pending: Promise<request.Response> | undefined;
      try {
        await blocker.query('BEGIN');
        const pid = (await blocker.query('SELECT pg_backend_pid() AS pid'))
          .rows[0].pid;
        await blocker.query(
          'SELECT id FROM appointments WHERE id=$1 FOR UPDATE',
          [row.id],
        );
        pending = move(row.id, target, token).then((r) => r);
        await waitForBlocker(pid);
        await blocker.query(
          'SELECT pg_sleep(GREATEST(0,extract(epoch FROM start_time-clock_timestamp()))+0.02) FROM schedules WHERE id=$1',
          [cutoff === 'source' ? source : target],
        );
        await blocker.query('COMMIT');
        const response = await pending;
        expect(response.status).toBe(409);
        expect(response.body.code).toBe('APPOINTMENT_TIME_RESTRICTION');
        expect(await snapshot(row.id, [source, target])).toEqual(before);
      } finally {
        await blocker.query('ROLLBACK');
        blocker.release();
        await pending;
      }
    },
  );
  it('rechecks inactive participants when reschedule waits on concurrent deactivation', async () => {
    const p = await pair(),
      before = await snapshot(p.row.id, [p.source, p.target]);
    const blocker = await pool.connect();
    let pending: Promise<request.Response> | undefined;
    try {
      await blocker.query('BEGIN');
      const pid = (await blocker.query('SELECT pg_backend_pid() AS pid'))
        .rows[0].pid;
      await blocker.query(
        'UPDATE users SET is_active=false WHERE id=(SELECT user_id FROM patients WHERE id=$1)',
        [f.patientId],
      );
      pending = move(p.row.id, p.target, admin).then((r) => r);
      await waitForBlocker(pid);
      await blocker.query('COMMIT');
      const response = await pending;
      expect(response.status).toBe(409);
      expect(response.body.code).toBe('PARTICIPANT_INACTIVE');
      expect(await snapshot(p.row.id, [p.source, p.target])).toEqual(before);
    } finally {
      await blocker.query('ROLLBACK');
      blocker.release();
      await pending;
      await pool.query(
        'UPDATE users SET is_active=true WHERE id=(SELECT user_id FROM patients WHERE id=$1)',
        [f.patientId],
      );
    }
  });
});
