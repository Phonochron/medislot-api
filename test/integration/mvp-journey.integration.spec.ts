import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { hash } from 'bcryptjs';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Pool } from 'pg';
import request from 'supertest';
import { integrationPool, fixtures } from '../helpers/database-fixtures';
import { createDatabaseTestApp } from '../helpers/create-database-test-app';

describe('MVP end-to-end patient journey on real PostgreSQL', () => {
  let app: NestExpressApplication, pool: Pool;
  const password = 'synthetic-mvp-password-with-32-characters';
  const suffix = randomUUID();
  beforeAll(async () => {
    pool = integrationPool();
    app = await createDatabaseTestApp(
      'synthetic-mvp-journey-jwt-secret-with-32-characters',
    );
  });
  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });
  it('missing patient profile returns 404 instead of exposing another profile or creating one implicitly', async () => {
    const fixture = await fixtures(pool);
    const userId = await fixture.user('PATIENT');
    const jwt = new JwtService({
      secret: 'synthetic-mvp-journey-jwt-secret-with-32-characters',
    });
    const token = jwt.sign(
      {},
      {
        subject: userId,
        issuer: 'medislot-api',
        audience: 'medislot-api',
        algorithm: 'HS256',
        expiresIn: 900,
      },
    );
    await request(app.getHttpServer())
      .get('/api/v1/patients/me')
      .auth(token, { type: 'bearer' })
      .expect(404);
    await request(app.getHttpServer())
      .patch('/api/v1/patients/me')
      .auth(token, { type: 'bearer' })
      .send({ fullName: 'Synthetic missing profile' })
      .expect(404);
  });
  it('register/login → directory/slots → booking/detail → reschedule → cancellation/rebooking → deactivation', async () => {
    const http = () => request(app.getHttpServer());
    const prefix = '/api/v1';
    const fixture = await fixtures(pool);
    const adminId = await fixture.user('ADMIN');
    const adminEmail = `admin-mvp-${suffix}@example.invalid`;
    await pool.query('UPDATE users SET email=$1,password_hash=$2 WHERE id=$3', [
      adminEmail,
      await hash(password, 12),
      adminId,
    ]);
    const admin = (
      await http()
        .post(`${prefix}/auth/login`)
        .send({ email: adminEmail, password })
        .expect(200)
    ).body.data.accessToken as string;
    const email = `patient-mvp-${suffix}@example.invalid`;
    const patient = (
      await http()
        .post(`${prefix}/auth/register`)
        .send({ email, password, fullName: 'Synthetic MVP Patient' })
        .expect(201)
    ).body.data;
    expect(patient.role).toBe('PATIENT');
    expect(patient).not.toHaveProperty('passwordHash');
    const token = (
      await http()
        .post(`${prefix}/auth/login`)
        .send({ email, password })
        .expect(200)
    ).body.data.accessToken as string;
    const speciality = (
      await http()
        .post(`${prefix}/specialities`)
        .auth(admin, { type: 'bearer' })
        .send({ name: `MVP ${suffix}` })
        .expect(201)
    ).body.data;
    const doctorEmail = `doctor-mvp-${suffix}@example.invalid`;
    const doctor = (
      await http()
        .post(`${prefix}/doctors`)
        .auth(admin, { type: 'bearer' })
        .send({
          email: doctorEmail,
          password,
          fullName: `MVP Doctor ${suffix}`,
          specialityId: speciality.id,
          licenseNumber: `SYNTHETIC-${suffix}`,
        })
        .expect(201)
    ).body.data;
    const doctorToken = (
      await http()
        .post(`${prefix}/auth/login`)
        .send({ email: doctorEmail, password })
        .expect(200)
    ).body.data.accessToken as string;
    const start = Date.now() + 7 * 86400000;
    const slot = async (offset: number) =>
      (
        await http()
          .post(`${prefix}/schedules`)
          .auth(doctorToken, { type: 'bearer' })
          .send({
            startTime: new Date(start + offset).toISOString(),
            endTime: new Date(start + offset + 1800000).toISOString(),
          })
          .expect(201)
      ).body.data;
    const first = await slot(0),
      target = await slot(3600000);
    const directory = (
      await http()
        .get(`${prefix}/doctors`)
        .query({ specialityId: speciality.id })
        .expect(200)
    ).body;
    expect(directory.data.map((row: { id: string }) => row.id)).toContain(
      doctor.id,
    );
    expect(JSON.stringify(directory)).not.toMatch(
      /passwordHash|licenseNumber|phoneNumber/,
    );
    const available = await http()
      .get(`${prefix}/doctors/${doctor.id}/schedules`)
      .expect(200);
    expect(available.body.data).toHaveLength(2);
    const booked = (
      await http()
        .post(`${prefix}/appointments`)
        .auth(token, { type: 'bearer' })
        .send({ scheduleId: first.id, reason: 'Synthetic test reason' })
        .expect(201)
    ).body.data;
    const detail = await http()
      .get(`${prefix}/appointments/${booked.id}`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    expect(detail.body.data.reason).toBe('Synthetic test reason');
    await http()
      .get(`${prefix}/appointments/${booked.id}`)
      .auth(doctorToken, { type: 'bearer' })
      .expect(200);
    const moved = await http()
      .patch(`${prefix}/appointments/${booked.id}/reschedule`)
      .auth(token, { type: 'bearer' })
      .send({ scheduleId: target.id })
      .expect(200);
    expect(moved.body.data.scheduleId).toBe(target.id);
    expect(moved.body.data.startTime).toBe(target.startTime);
    const own = await http()
      .get(`${prefix}/appointments/me`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    expect(own.body.meta.total).toBe(1);
    await http()
      .patch(`${prefix}/appointments/${booked.id}/cancellation`)
      .auth(token, { type: 'bearer' })
      .send({ reason: 'Synthetic cancellation' })
      .expect(200);
    await http()
      .patch(`${prefix}/appointments/${booked.id}/cancellation`)
      .auth(token, { type: 'bearer' })
      .send({ reason: 'Synthetic repeat' })
      .expect(200);
    const replacement = (
      await http()
        .post(`${prefix}/appointments`)
        .auth(token, { type: 'bearer' })
        .send({ scheduleId: target.id })
        .expect(201)
    ).body.data;
    expect(replacement.id).not.toBe(booked.id);
    const audits = await pool.query(
      'SELECT action FROM appointment_audits WHERE appointment_id=$1 ORDER BY created_at',
      [booked.id],
    );
    expect(audits.rows.map((row) => row.action)).toEqual([
      'CREATED',
      'RESCHEDULED',
      'CANCELLED',
    ]);
    await http()
      .patch(`${prefix}/users/${patient.id}`)
      .auth(admin, { type: 'bearer' })
      .send({ isActive: false })
      .expect(200);
    await http()
      .get(`${prefix}/appointments/me`)
      .auth(token, { type: 'bearer' })
      .expect(401);
  }, 30000);
});
