import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { JwtService } from '@nestjs/jwt';
import { Pool } from 'pg';
import request from 'supertest';
import { fixtures, integrationPool } from '../helpers/database-fixtures';
import { createDatabaseTestApp } from '../helpers/create-database-test-app';
import { AppointmentAuditService } from '../../src/modules/appointments/appointment-audit.service';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const prefix = '/api/v1/appointments';
const secret = 'synthetic-booking-test-secret-with-32-characters';
const signer = new JwtService({
  secret,
  signOptions: {
    issuer: 'medislot-api',
    audience: 'medislot-api',
    algorithm: 'HS256',
    expiresIn: 900,
  },
});

describe('Booking/cancellation HTTP with real PostgreSQL runtime role', () => {
  let app: NestExpressApplication,
    pool: Pool,
    f: Awaited<ReturnType<typeof fixtures>>;
  let admin: string,
    patient: string,
    doctor: string,
    otherPatient: string,
    otherDoctor: string;
  let otherPatientId: string, otherDoctorId: string;
  let day = 0;
  const http = () => request(app.getHttpServer());
  const post = (slot: string, token = patient, extra: object = {}) =>
    http()
      .post(prefix)
      .auth(token, { type: 'bearer' })
      .send({ scheduleId: slot, ...extra });
  const cancel = (
    id: string,
    token = patient,
    body: object = { reason: 'Synthetic cancellation' },
  ) =>
    http()
      .patch(`${prefix}/${id}/cancellation`)
      .auth(token, { type: 'bearer' })
      .send(body);
  const get = (path: string, token = patient) =>
    http().get(`${prefix}${path}`).auth(token, { type: 'bearer' });
  const times = () => {
    const start = new Date(Date.UTC(2039, 0, ++day, 10));
    return [
      start.toISOString(),
      new Date(start.getTime() + 1800000).toISOString(),
    ] as const;
  };
  const slot = () => f.slot(...times());
  const tokenFor = async (table: 'doctors' | 'patients', id: string) => {
    const userId = (
      await pool.query(`SELECT user_id FROM ${table} WHERE id=$1`, [id])
    ).rows[0].user_id as string;
    return signer.sign({}, { subject: userId });
  };
  const state = async (scheduleId: string) =>
    (
      await pool.query(
        `
    SELECT s.status, (SELECT count(*)::int FROM appointments WHERE schedule_id=s.id) AS total,
      (SELECT count(*)::int FROM appointments WHERE schedule_id=s.id AND status='CONFIRMED') AS active,
      (SELECT count(*)::int FROM appointment_audits WHERE old_schedule_id=s.id OR new_schedule_id=s.id) AS audits
    FROM schedules s WHERE s.id=$1`,
        [scheduleId],
      )
    ).rows[0];
  const waitForBlocker = async (pid: number) => {
    for (let attempt = 0; attempt < 300; attempt++) {
      const row = (
        await pool.query(
          'SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))) AS blocked',
          [pid],
        )
      ).rows[0];
      if (row.blocked) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(
      'HTTP transaction did not wait for the expected database lock',
    );
  };
  beforeAll(async () => {
    pool = integrationPool();
    f = await fixtures(pool);
    app = await createDatabaseTestApp(secret);
    admin = signer.sign({}, { subject: await f.user('ADMIN') });
    patient = await tokenFor('patients', f.patientId);
    doctor = await tokenFor('doctors', f.doctorId);
    otherPatientId = await f.patient();
    otherDoctorId = await f.doctor();
    otherPatient = await tokenFor('patients', otherPatientId);
    otherDoctor = await tokenFor('doctors', otherDoctorId);
  }, 60000);
  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });

  it('creates CONFIRMED with server snapshots, BOOKED slot, and one CREATED audit', async () => {
    const id = await slot();
    const response = await post(id, patient, {
      reason: '  Synthetic private consultation  ',
    }).expect(201);
    expect(response.body.data).toMatchObject({
      patientId: f.patientId,
      scheduleId: id,
      status: 'CONFIRMED',
      reason: 'Synthetic private consultation',
    });
    expect(await state(id)).toEqual({
      status: 'BOOKED',
      total: 1,
      active: 1,
      audits: 1,
    });
    const row = (
      await pool.query(
        'SELECT a.start_time=s.start_time AND a.end_time=s.end_time AS synchronized FROM appointments a JOIN schedules s ON s.id=a.schedule_id WHERE a.id=$1',
        [response.body.data.id],
      )
    ).rows[0];
    expect(row.synchronized).toBe(true);
    const audit = (
      await pool.query(
        'SELECT action,previous_status,new_status,old_schedule_id,new_schedule_id,actor_user_id FROM appointment_audits WHERE appointment_id=$1',
        [response.body.data.id],
      )
    ).rows[0];
    expect(audit).toMatchObject({
      action: 'CREATED',
      previous_status: null,
      new_status: 'CONFIRMED',
      old_schedule_id: null,
      new_schedule_id: id,
    });
    expect(audit.actor_user_id).toBe(signer.decode(patient).sub);
    expect(JSON.stringify(response.body)).not.toMatch(
      /passwordHash|licenseNumber|birthDate|phoneNumber|email/,
    );
  });
  it('validates identity, UUIDs, fields, reason lengths and role boundaries', async () => {
    const id = await slot();
    await post(id, doctor).expect(403);
    await post(id, patient, { patientId: otherPatientId }).expect(400);
    await post(id, admin).expect(400);
    for (const extra of [
      { doctorId: f.doctorId },
      { startTime: '2039-01-01T10:00:00Z' },
      { status: 'CONFIRMED' },
      { reason: 'x'.repeat(501) },
      { reason: null },
    ])
      await post(id, patient, extra).expect(400);
    await post('invalid').expect(400);
    await http().post(prefix).send({ scheduleId: id }).expect(401);
    expect(await state(id)).toEqual({
      status: 'AVAILABLE',
      total: 0,
      active: 0,
      audits: 0,
    });
  });
  it('allows admin booking on behalf of a patient and optional reason', async () => {
    const response = await post(await slot(), admin, {
      patientId: otherPatientId,
    }).expect(201);
    expect(response.body.data).toMatchObject({
      patientId: otherPatientId,
      reason: null,
    });
  });
  it('returns 404 for missing schedule or admin target patient', async () => {
    const missing = '00000000-0000-4000-8000-000000000001';
    await post(missing).expect(404);
    await post(await slot(), admin, { patientId: missing }).expect(404);
  });
  it('rejects BOOKED, UNAVAILABLE and started slots with stable codes', async () => {
    const id = await slot();
    await post(id).expect(201);
    expect((await post(id, otherPatient).expect(409)).body.code).toBe(
      'SLOT_UNAVAILABLE',
    );
    const closed = await slot();
    await pool.query("UPDATE schedules SET status='UNAVAILABLE' WHERE id=$1", [
      closed,
    ]);
    expect((await post(closed).expect(409)).body.code).toBe('SLOT_UNAVAILABLE');
    const past = await f.slot('2020-01-01T10:00:00Z', '2020-01-01T10:30:00Z');
    expect((await post(past).expect(409)).body.code).toBe(
      'APPOINTMENT_TIME_RESTRICTION',
    );
    expect(await state(past)).toMatchObject({ total: 0, audits: 0 });
  });
  it('scopes private details, reason visibility, pagination and admin filters', async () => {
    const [start, end] = times();
    const id = await f.slot(start, end);
    const booked = (
      await post(id, patient, { reason: 'Synthetic private reason' }).expect(
        201,
      )
    ).body.data;
    for (const token of [patient, doctor, admin]) {
      const response = await get(`/${booked.id}`, token).expect(200);
      expect(response.body.data.reason).toBe('Synthetic private reason');
      expect(response.headers['cache-control']).toContain('no-store');
    }
    for (const token of [otherPatient, otherDoctor]) {
      await get(`/${booked.id}`, token).expect(404);
      await cancel(booked.id, token).expect(404);
    }
    for (const [token, suffix] of [
      [patient, `patientId`],
      [doctor, 'doctor'],
    ] as const) {
      const result = await get('/me?limit=100', token).expect(200);
      expect(result.body.meta.total).toBeGreaterThan(0);
      for (const row of result.body.data)
        expect(
          suffix === 'patientId' ? row.patientId : row.schedule.doctorId,
        ).toBe(suffix === 'patientId' ? f.patientId : f.doctorId);
    }
    const query = new URLSearchParams({
      from: start,
      to: end,
      patientId: f.patientId,
      doctorId: f.doctorId,
      status: 'CONFIRMED',
      limit: '1',
    });
    const listed = await get(`?${query}`, admin).expect(200);
    expect(listed.body.data).toHaveLength(1);
    expect(listed.body.meta).toMatchObject({ total: 1, totalPages: 1 });
    expect(listed.body.data[0].id).toBe(booked.id);
    await get('', patient).expect(403);
    await get('', doctor).expect(403);
    await get('/me', admin).expect(403);
    await get(`/me?patientId=${otherPatientId}`).expect(400);
    await get(`/me?from=${start}`).expect(400);
    await get('/me?status=INVALID').expect(400);
    await get('/me?limit=101').expect(400);
  });
  it('cancels with history/audit, rebooks, and repeat cancellation never frees the new booking', async () => {
    const id = await slot();
    const booked = (await post(id).expect(201)).body.data;
    const cancelled = await cancel(booked.id, patient, {
      reason: '  Synthetic reason  ',
    }).expect(200);
    expect(cancelled.body.data.status).toBe('CANCELLED');
    expect(await state(id)).toEqual({
      status: 'AVAILABLE',
      total: 1,
      active: 0,
      audits: 2,
    });
    const audit = (
      await pool.query(
        "SELECT * FROM appointment_audits WHERE appointment_id=$1 AND action='CANCELLED'",
        [booked.id],
      )
    ).rows[0];
    expect(audit).toMatchObject({
      previous_status: 'CONFIRMED',
      new_status: 'CANCELLED',
      cancellation_reason: 'Synthetic reason',
      old_schedule_id: id,
      new_schedule_id: null,
    });
    const newBooking = (await post(id, otherPatient).expect(201)).body.data;
    expect(newBooking.id).not.toBe(booked.id);
    const repeated = await cancel(booked.id).expect(200);
    expect(repeated.body.data.updatedAt).toBe(cancelled.body.data.updatedAt);
    expect(await state(id)).toEqual({
      status: 'BOOKED',
      total: 2,
      active: 1,
      audits: 3,
    });
    expect((await get(`/${booked.id}`).expect(200)).body.data.reason).toBe(
      booked.reason,
    );
  });
  it.each(['doctor', 'admin'])(
    'permits cancellation by related %s',
    async (role) => {
      const id = await slot();
      const booked = (await post(id).expect(201)).body.data;
      await cancel(booked.id, role === 'doctor' ? doctor : admin).expect(200);
      expect(await state(id)).toMatchObject({
        status: 'AVAILABLE',
        active: 0,
        audits: 2,
      });
    },
  );
  it('requires a nonblank cancellation reason and rejects unknown fields', async () => {
    const booked = (await post(await slot()).expect(201)).body.data;
    for (const body of [
      {},
      { reason: '  ' },
      { reason: null },
      { reason: 'x'.repeat(501) },
      { reason: 'Synthetic', status: 'CANCELLED' },
    ])
      await cancel(booked.id, patient, body).expect(400);
    expect((await get(`/${booked.id}`).expect(200)).body.data.status).toBe(
      'CONFIRMED',
    );
  });
  it('rejects started cancellation and terminal transitions; cancelled repeats remain harmless', async () => {
    for (const status of ['CONFIRMED', 'COMPLETED', 'NO_SHOW', 'CANCELLED']) {
      const d = await f.doctor();
      const id = await f.slot(
        '2020-01-01T10:00:00Z',
        '2020-01-01T10:30:00Z',
        d,
      );
      const booked = await f.appointment(id, await f.patient());
      await pool.query('UPDATE appointments SET status=$1 WHERE id=$2', [
        status,
        booked.id,
      ]);
      await pool.query('UPDATE schedules SET status=$1 WHERE id=$2', [
        status === 'CANCELLED' ? 'AVAILABLE' : 'BOOKED',
        id,
      ]);
      const result = await cancel(booked.id, admin).expect(
        status === 'CANCELLED' ? 200 : 409,
      );
      if (status !== 'CANCELLED')
        expect(result.body.code).toBe(
          status === 'CONFIRMED'
            ? 'APPOINTMENT_TIME_RESTRICTION'
            : 'INVALID_STATE_TRANSITION',
        );
      expect(await state(id)).toMatchObject({ audits: 0 });
    }
  });
  it('blocks inactive participants, keeps history, and permits admin cancellation', async () => {
    const p = await f.patient(),
      d = await f.doctor();
    const pToken = await tokenFor('patients', p);
    const [start, end] = times();
    const id = await f.slot(start, end, d);
    const booked = (await post(id, admin, { patientId: p }).expect(201)).body
      .data;
    await pool.query(
      'UPDATE users SET is_active=false WHERE id IN (SELECT user_id FROM doctors WHERE id=$1 UNION ALL SELECT user_id FROM patients WHERE id=$2)',
      [d, p],
    );
    await get(`/${booked.id}`, pToken).expect(401);
    await get(`/${booked.id}`, admin).expect(200);
    await cancel(booked.id, admin).expect(200);
    expect(
      (await post(id, admin, { patientId: p }).expect(409)).body.code,
    ).toBe('PARTICIPANT_INACTIVE');
    const inactiveDoctorSlot = await f.slot(...times(), d);
    expect((await post(inactiveDoctorSlot).expect(409)).body.code).toBe(
      'PARTICIPANT_INACTIVE',
    );
    const activeDoctorSlot = await slot();
    expect(
      (await post(activeDoctorSlot, admin, { patientId: p }).expect(409)).body
        .code,
    ).toBe('PARTICIPANT_INACTIVE');
    expect(await state(id)).toMatchObject({ total: 1, active: 0, audits: 2 });
  });
  it('allows exactly one of 20 simultaneous patients to book one slot', async () => {
    const id = await slot();
    const patients = await Promise.all(
      Array.from({ length: 20 }, () => f.patient()),
    );
    const tokens = await Promise.all(
      patients.map((p) => tokenFor('patients', p)),
    );
    const results = await Promise.all(tokens.map((token) => post(id, token)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(19);
    for (const r of results.filter((r) => r.status === 409))
      expect(r.body.code).toBe('SLOT_UNAVAILABLE');
    expect(await state(id)).toEqual({
      status: 'BOOKED',
      total: 1,
      active: 1,
      audits: 1,
    });
  });
  it('rejects concurrent patient overlap across doctors and accepts adjacent intervals', async () => {
    const [start, end] = times();
    const a = await f.slot(start, end);
    const b = await f.slot(
      new Date(new Date(start).getTime() + 900000).toISOString(),
      new Date(new Date(end).getTime() + 900000).toISOString(),
      otherDoctorId,
    );
    const results = await Promise.all([post(a), post(b)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409)?.body.code).toBe(
      'PATIENT_TIME_CONFLICT',
    );
    const loser = results[0].status === 409 ? a : b;
    expect(await state(loser)).toEqual({
      status: 'AVAILABLE',
      total: 0,
      active: 0,
      audits: 0,
    });
    const winningEnd = results.find((r) => r.status === 201)!.body.data.endTime;
    const adjacent = await f.slot(
      winningEnd,
      new Date(new Date(winningEnd).getTime() + 1800000).toISOString(),
      await f.doctor(),
    );
    await post(adjacent).expect(201);
  });
  it('concurrent cancellations produce one audit and release the slot once', async () => {
    const id = await slot();
    const booked = (await post(id).expect(201)).body.data;
    const results = await Promise.all([
      cancel(booked.id, patient),
      cancel(booked.id, doctor),
      cancel(booked.id, admin),
    ]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(await state(id)).toEqual({
      status: 'AVAILABLE',
      total: 1,
      active: 0,
      audits: 2,
    });
  });
  it.each(['create', 'cancel'])(
    'rolls back appointment, slot and audit if %s audit persistence fails',
    async (operation) => {
      const id = await slot();
      const booked =
        operation === 'cancel'
          ? (await post(id).expect(201)).body.data
          : undefined;
      const before = await state(id);
      const audit = app.get(AppointmentAuditService);
      const record = audit.record.bind(audit);
      const spy = jest
        .spyOn(audit, 'record')
        .mockImplementationOnce(async (tx, data) => {
          await record(tx, data); // A real insert occurred before the injected failure.
          throw new Error(
            'Synthetic persistence failure; must not escape HTTP',
          );
        });
      try {
        const response = await (booked ? cancel(booked.id) : post(id)).expect(
          500,
        );
        expect(response.body.code).toBe('INTERNAL_ERROR');
        expect(JSON.stringify(response.body)).not.toContain(
          'Synthetic persistence',
        );
      } finally {
        spy.mockRestore();
      }
      expect(await state(id)).toEqual(before);
      if (booked)
        expect((await get(`/${booked.id}`).expect(200)).body.data.status).toBe(
          'CONFIRMED',
        );
    },
  );
  it('cancel racing with a new booking preserves consistent occupancy', async () => {
    const id = await slot();
    const booked = (await post(id).expect(201)).body.data;
    const results = await Promise.all([
      cancel(booked.id),
      post(id, otherPatient),
    ]);
    expect(results[0].status).toBe(200);
    expect([201, 409]).toContain(results[1].status);
    const current = await state(id);
    expect(current).toEqual(
      results[1].status === 201
        ? { status: 'BOOKED', total: 2, active: 1, audits: 3 }
        : { status: 'AVAILABLE', total: 1, active: 0, audits: 2 },
    );
  });
  it('rechecks participant activity after waiting for concurrent deactivation', async () => {
    const p = await f.patient();
    const id = await slot();
    const blocker = await pool.connect();
    let pending: Promise<request.Response> | undefined;
    try {
      await blocker.query('BEGIN');
      const pid = (await blocker.query('SELECT pg_backend_pid() AS pid'))
        .rows[0].pid as number;
      await blocker.query(
        'UPDATE users SET is_active=false WHERE id=(SELECT user_id FROM patients WHERE id=$1)',
        [p],
      );
      pending = post(id, admin, { patientId: p }).then((r) => r);
      await waitForBlocker(pid);
      await blocker.query('COMMIT');
      const response = await pending;
      expect(response.status).toBe(409);
      expect(response.body.code).toBe('PARTICIPANT_INACTIVE');
      expect(await state(id)).toEqual({
        status: 'AVAILABLE',
        total: 0,
        active: 0,
        audits: 0,
      });
    } finally {
      await blocker.query('ROLLBACK');
      blocker.release();
      await pending;
    }
  });
  it.each(['booking', 'cancellation'])(
    'uses current database time after %s waits across the cutoff',
    async (operation) => {
      const d = await f.doctor(),
        p = await f.patient();
      const interval = (
        await pool.query(
          "SELECT clock_timestamp()+interval '4 seconds' AS start, clock_timestamp()+interval '30 minutes' AS finish",
        )
      ).rows[0];
      const id = await f.slot(
        interval.start.toISOString(),
        interval.finish.toISOString(),
        d,
      );
      const booked =
        operation === 'cancellation'
          ? (await post(id, admin, { patientId: p }).expect(201)).body.data
          : undefined;
      const blocker = await pool.connect();
      let pending: Promise<request.Response> | undefined;
      const before = await state(id);
      try {
        await blocker.query('BEGIN');
        const pid = (await blocker.query('SELECT pg_backend_pid() AS pid'))
          .rows[0].pid as number;
        if (booked)
          await blocker.query(
            'SELECT id FROM appointments WHERE id=$1 FOR UPDATE',
            [booked.id],
          );
        else
          await blocker.query(
            'SELECT id FROM schedules WHERE id=$1 FOR UPDATE',
            [id],
          );
        pending = (
          booked ? cancel(booked.id, admin) : post(id, admin, { patientId: p })
        ).then((r) => r);
        await waitForBlocker(pid);
        await blocker.query(
          'SELECT pg_sleep(GREATEST(0,extract(epoch FROM start_time-clock_timestamp()))+0.02) FROM schedules WHERE id=$1',
          [id],
        );
        await blocker.query('COMMIT');
        const response = await pending;
        expect(response.status).toBe(409);
        expect(response.body.code).toBe('APPOINTMENT_TIME_RESTRICTION');
        expect(await state(id)).toEqual(before);
      } finally {
        await blocker.query('ROLLBACK');
        blocker.release();
        await pending;
      }
    },
  );
  it('reconciliation SQL accepts consistent occupancy and detects stored status drift', async () => {
    const id = await slot();
    const booked = (await post(id).expect(201)).body.data;
    const sql = readFileSync(
      'docs/operations/appointment-reconciliation.sql',
      'utf8',
    );
    const detected = async () =>
      (await pool.query(sql)).rows.some((row) => row.id === id);
    expect(await detected()).toBe(false);
    await pool.query("UPDATE schedules SET status='AVAILABLE' WHERE id=$1", [
      id,
    ]);
    expect(await detected()).toBe(true);
    await pool.query("UPDATE schedules SET status='BOOKED' WHERE id=$1", [id]);
    await cancel(booked.id).expect(200);
    expect(await detected()).toBe(false);
  });
  it('runs register/login, public discovery, booking, retrieval and cancellation through HTTP', async () => {
    const email = `synthetic-${randomUUID()}@example.invalid`,
      password = 'synthetic-flow-password-123';
    await http()
      .post('/api/v1/auth/register')
      .send({ email, password, fullName: 'Synthetic Flow Patient' })
      .expect(201);
    const login = await http()
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    const token = login.body.data.accessToken as string;
    const [startTime, endTime] = times();
    const created = await http()
      .post('/api/v1/schedules')
      .auth(doctor, { type: 'bearer' })
      .send({ startTime, endTime })
      .expect(201);
    await http().get(`/api/v1/doctors/${f.doctorId}`).expect(200);
    const query = new URLSearchParams({ from: startTime, to: endTime });
    const available = await http()
      .get(`/api/v1/doctors/${f.doctorId}/schedules?${query}`)
      .expect(200);
    expect(available.body.data.map((row: { id: string }) => row.id)).toContain(
      created.body.data.id,
    );
    const booking = await post(created.body.data.id, token).expect(201);
    expect((await get('/me', token).expect(200)).body.meta.total).toBe(1);
    await get(`/${booking.body.data.id}`, token).expect(200);
    await cancel(booking.body.data.id, token).expect(200);
    expect(
      (await get('/me?status=CANCELLED', token).expect(200)).body.data[0].id,
    ).toBe(booking.body.data.id);
    expect(await state(created.body.data.id)).toEqual({
      status: 'AVAILABLE',
      total: 1,
      active: 0,
      audits: 2,
    });
  });
});
