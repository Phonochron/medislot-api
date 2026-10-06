import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { JwtService } from '@nestjs/jwt';
import { compare, getRounds } from 'bcryptjs';
import { Pool } from 'pg';
import request from 'supertest';
import { fixtures, integrationPool } from '../helpers/database-fixtures';
import { createDatabaseTestApp } from '../helpers/create-database-test-app';

const prefix = '/api/v1';
const secret = 'synthetic-core-domain-test-secret-with-32-characters';
const signer = new JwtService({
  secret,
  signOptions: {
    issuer: 'medislot-api',
    audience: 'medislot-api',
    algorithm: 'HS256',
    expiresIn: 900,
  },
});
const password = 'synthetic-core-password-123';

describe('Core domain HTTP with real PostgreSQL runtime role', () => {
  let app: NestExpressApplication,
    pool: Pool,
    f: Awaited<ReturnType<typeof fixtures>>;
  let adminToken: string,
    doctorToken: string,
    otherDoctorToken: string,
    patientToken: string,
    otherPatientToken: string;
  let otherDoctorId: string,
    specialityId: string,
    otherDoctorUserId: string,
    namePrefix: string;
  let day = 0;
  const http = () => request(app.getHttpServer());
  const range = () => {
    const start = new Date(Date.UTC(2038, 0, ++day, 10));
    const end = new Date(start.getTime() + 1800000);
    return { startTime: start.toISOString(), endTime: end.toISOString() };
  };
  const create = (body: object, token = doctorToken) =>
    http()
      .post(`${prefix}/schedules`)
      .auth(token, { type: 'bearer' })
      .send(body);
  const patch = (id: string, body: object, token = doctorToken) =>
    http()
      .patch(`${prefix}/schedules/${id}`)
      .auth(token, { type: 'bearer' })
      .send(body);
  const remove = (id: string, token = doctorToken) =>
    http().delete(`${prefix}/schedules/${id}`).auth(token, { type: 'bearer' });
  beforeAll(async () => {
    pool = integrationPool();
    f = await fixtures(pool);
    app = await createDatabaseTestApp(secret);
    otherDoctorId = await f.doctor();
    const otherPatientId = await f.patient();
    const doctor = (
      await pool.query(
        'SELECT user_id,speciality_id FROM doctors WHERE id=$1',
        [f.doctorId],
      )
    ).rows[0];
    specialityId = doctor.speciality_id;
    doctorToken = signer.sign({}, { subject: doctor.user_id });
    otherDoctorUserId = (
      await pool.query('SELECT user_id FROM doctors WHERE id=$1', [
        otherDoctorId,
      ])
    ).rows[0].user_id;
    otherDoctorToken = signer.sign({}, { subject: otherDoctorUserId });
    patientToken = signer.sign(
      {},
      {
        subject: (
          await pool.query('SELECT user_id FROM patients WHERE id=$1', [
            f.patientId,
          ])
        ).rows[0].user_id,
      },
    );
    otherPatientToken = signer.sign(
      {},
      {
        subject: (
          await pool.query('SELECT user_id FROM patients WHERE id=$1', [
            otherPatientId,
          ])
        ).rows[0].user_id,
      },
    );
    adminToken = signer.sign({}, { subject: await f.user('ADMIN') });
    namePrefix = `Core ${randomUUID()} `;
    await pool.query('UPDATE doctors SET full_name=$1 WHERE id=$2', [
      `${namePrefix}Alpha`,
      f.doctorId,
    ]);
    await pool.query('UPDATE doctors SET full_name=$1 WHERE id=$2', [
      `${namePrefix}Beta%`,
      otherDoctorId,
    ]);
  }, 60000);
  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });

  it('supports public speciality pagination and admin CRUD with empty 204 deletion', async () => {
    const ready = await http().get(`${prefix}/health/ready`).expect(200);
    expect(ready.body.data.dependencies.database).toBe('up');
    const list = await http().get(`${prefix}/specialities?limit=2`).expect(200);
    expect(list.body.meta.limit).toBe(2);
    await http()
      .post(`${prefix}/specialities`)
      .auth(patientToken, { type: 'bearer' })
      .send({ name: 'Forbidden' })
      .expect(403);
    const name = `Core speciality ${randomUUID()}`;
    const created = await http()
      .post(`${prefix}/specialities`)
      .auth(adminToken, { type: 'bearer' })
      .send({ name: ` ${name} `, description: 'Description' })
      .expect(201);
    expect(created.body.data.name).toBe(name);
    const duplicate = await http()
      .post(`${prefix}/specialities`)
      .auth(adminToken, { type: 'bearer' })
      .send({ name })
      .expect(409);
    expect(duplicate.body.code).toBe('SPECIALITY_ALREADY_EXISTS');
    await http()
      .patch(`${prefix}/specialities/${created.body.data.id}`)
      .auth(adminToken, { type: 'bearer' })
      .send({ description: null })
      .expect(200);
    const deleted = await http()
      .delete(`${prefix}/specialities/${created.body.data.id}`)
      .auth(adminToken, { type: 'bearer' })
      .expect(204);
    expect(deleted.text).toBe('');
    const inUse = await http()
      .delete(`${prefix}/specialities/${specialityId}`)
      .auth(adminToken, { type: 'bearer' })
      .expect(409);
    expect(inUse.body.code).toBe('SPECIALITY_IN_USE');
    await http()
      .delete(`${prefix}/specialities/${randomUUID()}`)
      .auth(adminToken, { type: 'bearer' })
      .expect(404);
  });
  it('provisions a doctor atomically with bcrypt and keeps directory response private fields absent', async () => {
    const email = `${randomUUID()}@example.invalid`;
    const body = {
      email: ` ${email.toUpperCase()} `,
      password,
      fullName: 'Provisioned Doctor',
      specialityId,
      licenseNumber: randomUUID(),
      bio: 'Biography',
    };
    await http().post(`${prefix}/doctors`).send(body).expect(401);
    await http()
      .post(`${prefix}/doctors`)
      .auth(patientToken, { type: 'bearer' })
      .send(body)
      .expect(403);
    const created = await http()
      .post(`${prefix}/doctors`)
      .auth(adminToken, { type: 'bearer' })
      .send(body)
      .expect(201);
    const doctor = created.body.data;
    expect(doctor.user.email).toBe(email);
    expect(JSON.stringify(created.body)).not.toMatch(
      /passwordHash|password_hash/,
    );
    const stored = (
      await pool.query('SELECT role,password_hash FROM users WHERE id=$1', [
        doctor.userId,
      ])
    ).rows[0];
    expect(stored.role).toBe('DOCTOR');
    expect(getRounds(stored.password_hash)).toBe(12);
    expect(await compare(password, stored.password_hash)).toBe(true);
    const publicData = (
      await http().get(`${prefix}/doctors/${doctor.id}`).expect(200)
    ).body.data;
    expect(publicData).not.toHaveProperty('licenseNumber');
    expect(publicData).not.toHaveProperty('user');
    expect(publicData).not.toHaveProperty('userId');
    const login = await http()
      .post(`${prefix}/auth/login`)
      .send({ email, password })
      .expect(200);
    await http()
      .get(`${prefix}/doctors/me`)
      .auth(login.body.data.accessToken, { type: 'bearer' })
      .expect(200);
    const missingEmail = `${randomUUID()}@example.invalid`;
    await http()
      .post(`${prefix}/doctors`)
      .auth(adminToken, { type: 'bearer' })
      .send({ ...body, email: missingEmail, specialityId: randomUUID() })
      .expect(404);
    expect(
      (
        await pool.query(
          'SELECT count(*)::int AS total FROM users WHERE email=$1',
          [missingEmail],
        )
      ).rows[0].total,
    ).toBe(0);
    const duplicateEmail = await http()
      .post(`${prefix}/doctors`)
      .auth(adminToken, { type: 'bearer' })
      .send({ ...body, licenseNumber: randomUUID() })
      .expect(409);
    expect(duplicateEmail.body.code).toBe('EMAIL_ALREADY_EXISTS');
    const duplicateLicenseEmail = `${randomUUID()}@example.invalid`;
    const duplicateLicense = await http()
      .post(`${prefix}/doctors`)
      .auth(adminToken, { type: 'bearer' })
      .send({ ...body, email: duplicateLicenseEmail })
      .expect(409);
    expect(duplicateLicense.body.code).toBe('LICENSE_ALREADY_EXISTS');
    expect(
      (
        await pool.query(
          'SELECT count(*)::int AS total FROM users WHERE email=$1',
          [duplicateLicenseEmail],
        )
      ).rows[0].total,
    ).toBe(0);
    await http()
      .post(`${prefix}/doctors`)
      .auth(adminToken, { type: 'bearer' })
      .send({ ...body, role: 'ADMIN' })
      .expect(400);
  });
  it('keeps doctor self updates separate from admin-managed license and speciality', async () => {
    const own = await http()
      .get(`${prefix}/doctors/me`)
      .auth(doctorToken, { type: 'bearer' })
      .expect(200);
    expect(own.body.data.id).toBe(f.doctorId);
    expect(own.body.data).toHaveProperty('licenseNumber');
    await http()
      .get(`${prefix}/doctors/me`)
      .auth(patientToken, { type: 'bearer' })
      .expect(403);
    await http()
      .patch(`${prefix}/doctors/me`)
      .auth(doctorToken, { type: 'bearer' })
      .send({ bio: 'Updated biography' })
      .expect(200);
    for (const extra of [
      { licenseNumber: randomUUID() },
      { specialityId },
      { userId: randomUUID() },
      { isActive: false },
    ])
      await http()
        .patch(`${prefix}/doctors/me`)
        .auth(doctorToken, { type: 'bearer' })
        .send(extra)
        .expect(400);
    await http()
      .patch(`${prefix}/doctors/${otherDoctorId}`)
      .auth(doctorToken, { type: 'bearer' })
      .send({ bio: 'Forbidden' })
      .expect(403);
    await http()
      .patch(`${prefix}/doctors/${f.doctorId}`)
      .auth(adminToken, { type: 'bearer' })
      .send({ licenseNumber: randomUUID(), bio: null })
      .expect(200);
    await http()
      .patch(`${prefix}/doctors/${f.doctorId}`)
      .auth(adminToken, { type: 'bearer' })
      .send({ specialityId: randomUUID() })
      .expect(404);
    await http()
      .patch(`${prefix}/doctors/${randomUUID()}`)
      .auth(adminToken, { type: 'bearer' })
      .send({ bio: 'Missing' })
      .expect(404);
  });
  it('isolates patient profiles and rejects doctor/admin role on patient endpoints', async () => {
    const other = (
      await http()
        .get(`${prefix}/patients/me`)
        .auth(otherPatientToken, { type: 'bearer' })
        .expect(200)
    ).body.data;
    const updated = await http()
      .patch(`${prefix}/patients/me`)
      .auth(patientToken, { type: 'bearer' })
      .send({
        fullName: 'Own Patient',
        birthDate: '2000-02-29',
        phoneNumber: '12345',
      })
      .expect(200);
    expect(updated.body.data).toMatchObject({
      id: f.patientId,
      fullName: 'Own Patient',
      birthDate: '2000-02-29',
    });
    expect(
      (
        await http()
          .get(`${prefix}/patients/me`)
          .auth(otherPatientToken, { type: 'bearer' })
      ).body.data,
    ).toEqual(other);
    for (const token of [doctorToken, adminToken])
      await http()
        .get(`${prefix}/patients/me`)
        .auth(token, { type: 'bearer' })
        .expect(403);
    await http()
      .patch(`${prefix}/patients/me`)
      .auth(patientToken, { type: 'bearer' })
      .send({ userId: randomUUID() })
      .expect(400);
  });
  it('filters active directory by literal name/speciality and validates pagination', async () => {
    const found = await http()
      .get(`${prefix}/doctors`)
      .query({ name: namePrefix.toLowerCase(), specialityId, limit: 1 })
      .expect(200);
    expect(found.body.meta.total).toBe(2);
    expect(found.body.data).toHaveLength(1);
    const literal = await http()
      .get(`${prefix}/doctors`)
      .query({ name: `${namePrefix}Beta%` })
      .expect(200);
    expect(literal.body.data.map((d: { id: string }) => d.id)).toEqual([
      otherDoctorId,
    ]);
    const wildcards = await http()
      .get(`${prefix}/doctors`)
      .query({ name: '%' })
      .expect(200);
    expect(
      wildcards.body.data.every((d: { fullName: string }) =>
        d.fullName.includes('%'),
      ),
    ).toBe(true);
    await http().get(`${prefix}/doctors?limit=101`).expect(400);
    await http().get(`${prefix}/doctors?specialityId=invalid`).expect(400);
    await http().get(`${prefix}/doctors?unknown=field`).expect(400);
  });
  it('requires paired future availability and matches slots fully inside the range', async () => {
    const times = range();
    await f.slot(times.startTime, times.endTime);
    const result = await http()
      .get(`${prefix}/doctors`)
      .query({
        name: namePrefix,
        availableFrom: times.startTime,
        availableTo: times.endTime,
      })
      .expect(200);
    expect(result.body.data.map((d: { id: string }) => d.id)).toEqual([
      f.doctorId,
    ]);
    const tooNarrow = await http()
      .get(`${prefix}/doctors`)
      .query({
        name: namePrefix,
        availableFrom: times.startTime,
        availableTo: new Date(
          new Date(times.endTime).getTime() - 1,
        ).toISOString(),
      })
      .expect(200);
    expect(tooNarrow.body.data).toHaveLength(0);
    await http()
      .get(`${prefix}/doctors`)
      .query({ availableFrom: times.startTime })
      .expect(400);
    await http()
      .get(`${prefix}/doctors`)
      .query({
        availableFrom: '2000-01-01T00:00:00Z',
        availableTo: '2000-01-02T00:00:00Z',
      })
      .expect(400);
    await http()
      .get(`${prefix}/doctors`)
      .query({
        availableFrom: times.startTime,
        availableTo: '2039-01-01T00:00:00Z',
      })
      .expect(400);
  });
  it('hides inactive doctors and their public schedules', async () => {
    await pool.query('UPDATE users SET is_active=false WHERE id=$1', [
      otherDoctorUserId,
    ]);
    try {
      await http().get(`${prefix}/doctors/${otherDoctorId}`).expect(404);
      await http()
        .get(`${prefix}/doctors/${otherDoctorId}/schedules`)
        .expect(404);
      expect(
        (
          await http().get(`${prefix}/doctors`).query({ name: namePrefix })
        ).body.data.map((d: { id: string }) => d.id),
      ).not.toContain(otherDoctorId);
      await http()
        .get(`${prefix}/schedules/me`)
        .auth(otherDoctorToken, { type: 'bearer' })
        .expect(401);
    } finally {
      await pool.query('UPDATE users SET is_active=true WHERE id=$1', [
        otherDoctorUserId,
      ]);
    }
  });
  it('creates doctor-owned and admin-selected slots with UTC timestamps', async () => {
    const created = await create(range()).expect(201);
    expect(created.body.data).toMatchObject({
      doctorId: f.doctorId,
      status: 'AVAILABLE',
    });
    await create({ ...range(), doctorId: f.doctorId }).expect(400);
    await create(range(), adminToken).expect(400);
    const admin = await create(
      { ...range(), doctorId: otherDoctorId },
      adminToken,
    ).expect(201);
    expect(admin.body.data.doctorId).toBe(otherDoctorId);
    const times = range();
    const startTime = times.startTime.replace(
      'T10:00:00.000Z',
      'T17:00:00+07:00',
    );
    const offset = await create({ ...times, startTime }).expect(201);
    expect(offset.body.data.startTime).toBe(times.startTime);
    await create({ ...range(), doctorId: randomUUID() }, adminToken).expect(
      404,
    );
    await create(range(), patientToken).expect(403);
  });
  it('rejects invalid intervals, timezone-less input and client-controlled status/ownership', async () => {
    const times = range();
    for (const invalid of [
      { ...times, startTime: '2038-02-30T10:00:00Z' },
      { ...times, startTime: '2038-01-01T10:00:00' },
      { ...times, endTime: times.startTime },
      { ...times, status: 'BOOKED' },
      { ...times, startTime: null },
    ])
      await create(invalid).expect(400);
    const past = await create({
      startTime: '2000-01-01T10:00:00Z',
      endTime: '2000-01-01T10:30:00Z',
    }).expect(409);
    expect(past.body.code).toBe('APPOINTMENT_TIME_RESTRICTION');
    const slot = await f.slot(times.startTime, times.endTime);
    await patch(slot, { doctorId: otherDoctorId }).expect(400);
    await patch(slot, { status: 'BOOKED' }).expect(400);
  });
  it('maps doctor overlap to 409, accepts adjacent intervals and includes unavailable slots in exclusion', async () => {
    const times = range();
    const first = await create(times).expect(201);
    const conflict = await create(times).expect(409);
    expect(conflict.body.code).toBe('SCHEDULE_TIME_CONFLICT');
    const adjacent = {
      startTime: times.endTime,
      endTime: new Date(
        new Date(times.endTime).getTime() + 1800000,
      ).toISOString(),
    };
    const second = await create(adjacent).expect(201);
    await patch(first.body.data.id, { status: 'UNAVAILABLE' }).expect(200);
    expect((await create(times).expect(409)).body.code).toBe(
      'SCHEDULE_TIME_CONFLICT',
    );
    const update = await patch(second.body.data.id, {
      startTime: times.startTime,
    }).expect(409);
    expect(update.body.code).toBe('SCHEDULE_TIME_CONFLICT');
    expect(
      (
        await pool.query('SELECT start_time FROM schedules WHERE id=$1', [
          second.body.data.id,
        ])
      ).rows[0].start_time.toISOString(),
    ).toBe(adjacent.startTime);
  });
  it('allows exactly one of 20 concurrent HTTP slot creations', async () => {
    const times = range();
    const results = await Promise.all(
      Array.from({ length: 20 }, () => create(times)),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(19);
    for (const result of results.filter((r) => r.status === 409))
      expect(result.body.code).toBe('SCHEDULE_TIME_CONFLICT');
    expect(
      (
        await pool.query(
          'SELECT count(*)::int AS total FROM schedules WHERE doctor_id=$1 AND start_time=$2',
          [f.doctorId, times.startTime],
        )
      ).rows[0].total,
    ).toBe(1);
  });
  it('enforces ownership with 404 for doctor mutation and 403 for patient mutation', async () => {
    const times = range();
    const slot = await f.slot(times.startTime, times.endTime);
    await patch(slot, { status: 'UNAVAILABLE' }, otherDoctorToken).expect(404);
    await remove(slot, otherDoctorToken).expect(404);
    await patch(slot, { status: 'UNAVAILABLE' }, patientToken).expect(403);
    await http()
      .get(`${prefix}/schedules/me`)
      .query({ doctorId: otherDoctorId })
      .auth(doctorToken, { type: 'bearer' })
      .expect(404);
    await http()
      .get(`${prefix}/schedules`)
      .auth(doctorToken, { type: 'bearer' })
      .expect(403);
    const deleted = await remove(slot, adminToken).expect(204);
    expect(deleted.text).toBe('');
    await remove(slot).expect(404);
  });
  it('lists public available future slots and supports private status/date pagination', async () => {
    const times = range();
    const slot = await f.slot(times.startTime, times.endTime);
    await patch(slot, { status: 'UNAVAILABLE' }).expect(200);
    const query = { from: times.startTime, to: times.endTime };
    expect(
      (
        await http()
          .get(`${prefix}/doctors/${f.doctorId}/schedules`)
          .query(query)
          .expect(200)
      ).body.data,
    ).toHaveLength(0);
    const privateList = await http()
      .get(`${prefix}/schedules/me`)
      .query({ ...query, status: 'UNAVAILABLE' })
      .auth(doctorToken, { type: 'bearer' })
      .expect(200);
    expect(privateList.body.data.map((s: { id: string }) => s.id)).toEqual([
      slot,
    ]);
    await patch(slot, { status: 'AVAILABLE' }).expect(200);
    const publicList = await http()
      .get(`${prefix}/doctors/${f.doctorId}/schedules`)
      .query(query)
      .expect(200);
    expect(publicList.body.data.map((s: { id: string }) => s.id)).toEqual([
      slot,
    ]);
    expect(JSON.stringify(publicList.body)).not.toMatch(
      /patient|appointment|reason|email|licenseNumber/,
    );
    await http()
      .get(`${prefix}/doctors/${f.doctorId}/schedules`)
      .query({ from: times.startTime })
      .expect(400);
    await http()
      .get(`${prefix}/doctors/${f.doctorId}/schedules`)
      .query({ from: times.startTime, to: '2039-01-01T00:00:00Z' })
      .expect(400);
    const admin = await http()
      .get(`${prefix}/schedules`)
      .query({ ...query, doctorId: f.doctorId, limit: 1 })
      .auth(adminToken, { type: 'bearer' })
      .expect(200);
    expect(admin.body.meta.total).toBe(1);
  });
  it('guards active appointments and never exposes patient identity/reason in public reads', async () => {
    const times = range();
    const slot = await f.slot(times.startTime, times.endTime);
    const appointment = await f.appointment(slot);
    await pool.query('UPDATE appointments SET reason=$1 WHERE id=$2', [
      'Private medical reason',
      appointment.id,
    ]);
    for (const token of [doctorToken, adminToken]) {
      for (const input of [
        { status: 'UNAVAILABLE' },
        {
          endTime: new Date(
            new Date(times.endTime).getTime() + 60000,
          ).toISOString(),
        },
      ])
        expect((await patch(slot, input, token).expect(409)).body.code).toBe(
          'SCHEDULE_HAS_ACTIVE_APPOINTMENT',
        );
      expect((await remove(slot, token).expect(409)).body.code).toBe(
        'SCHEDULE_HAS_ACTIVE_APPOINTMENT',
      );
    }
    const publicList = await http()
      .get(`${prefix}/doctors/${f.doctorId}/schedules`)
      .query({ from: times.startTime, to: times.endTime })
      .expect(200);
    expect(publicList.body.data).toHaveLength(0);
    const directory = await http()
      .get(`${prefix}/doctors`)
      .query({
        name: namePrefix,
        availableFrom: times.startTime,
        availableTo: times.endTime,
      })
      .expect(200);
    expect(directory.body.data).toHaveLength(0);
    expect(JSON.stringify(publicList.body)).not.toContain(
      'Private medical reason',
    );
  });
  it('preserves cancelled history while permitting closure of an empty future slot', async () => {
    const times = range();
    const slot = await f.slot(times.startTime, times.endTime);
    const appointment = await f.appointment(slot);
    await pool.query("UPDATE appointments SET status='CANCELLED' WHERE id=$1", [
      appointment.id,
    ]);
    expect(
      (
        await patch(slot, {
          endTime: new Date(
            new Date(times.endTime).getTime() + 60000,
          ).toISOString(),
        }).expect(409)
      ).body.code,
    ).toBe('SCHEDULE_HAS_HISTORY');
    expect((await remove(slot).expect(409)).body.code).toBe(
      'SCHEDULE_HAS_HISTORY',
    );
    await patch(slot, { status: 'UNAVAILABLE' }).expect(200);
    expect(
      (
        await pool.query(
          'SELECT count(*)::int AS total FROM appointments WHERE id=$1',
          [appointment.id],
        )
      ).rows[0].total,
    ).toBe(1);
  });
  it('protects slots referenced only by reschedule audit history', async () => {
    const oldTimes = range(),
      newTimes = range();
    const oldSlot = await f.slot(oldTimes.startTime, oldTimes.endTime),
      newSlot = await f.slot(newTimes.startTime, newTimes.endTime);
    const appointment = await f.appointment(newSlot);
    const actor = await f.user('ADMIN');
    await pool.query(
      "INSERT INTO appointment_audits(appointment_id,actor_user_id,action,previous_status,new_status,old_schedule_id,new_schedule_id) VALUES($1,$2,'RESCHEDULED','CONFIRMED','CONFIRMED',$3,$4)",
      [appointment.id, actor, oldSlot, newSlot],
    );
    expect((await remove(oldSlot).expect(409)).body.code).toBe(
      'SCHEDULE_HAS_HISTORY',
    );
    expect(
      (
        await patch(oldSlot, {
          endTime: new Date(
            new Date(oldTimes.endTime).getTime() + 60000,
          ).toISOString(),
        }).expect(409)
      ).body.code,
    ).toBe('SCHEDULE_HAS_HISTORY');
  });
  it('rejects mutation of past slots and filters them from public lists', async () => {
    const slot = await f.slot('2000-01-01T10:00:00Z', '2000-01-01T10:30:00Z');
    expect(
      (await patch(slot, { status: 'UNAVAILABLE' }).expect(409)).body.code,
    ).toBe('APPOINTMENT_TIME_RESTRICTION');
    expect((await remove(slot).expect(409)).body.code).toBe(
      'APPOINTMENT_TIME_RESTRICTION',
    );
    const result = await http()
      .get(`${prefix}/doctors/${f.doctorId}/schedules`)
      .query({ from: '2000-01-01T00:00:00Z', to: '2000-01-02T00:00:00Z' })
      .expect(200);
    expect(result.body.data).toHaveLength(0);
  });
});
