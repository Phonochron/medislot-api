import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { hash, compare, getRounds } from 'bcryptjs';
import { Pool } from 'pg';
import { Prisma } from '@prisma/client';
import { DatabaseService } from '../../src/infrastructure/database/database.service';
import request from 'supertest';
import { integrationPool } from '../helpers/database-fixtures';

const secret = 'synthetic-authentication-test-secret-with-32-characters';
const password = 'synthetic-test-password-123';
const prefix = '/api/v1';
const signer = new JwtService({
  secret,
  signOptions: {
    algorithm: 'HS256',
    issuer: 'medislot-api',
    audience: 'medislot-api',
    expiresIn: 900,
  },
});

describe('Authentication HTTP with real PostgreSQL', () => {
  let app: NestExpressApplication;
  let pool: Pool;
  let adminId: string;
  let adminToken: string;
  let patientId: string;
  let patientToken: string;
  let email: string;
  beforeAll(async () => {
    pool = integrationPool();
    // Validate test destination before creating an application/client.
    const runtime = new URL(process.env.TEST_DATABASE_URL!);
    runtime.username = process.env.DB_RUNTIME_ROLE ?? 'medislot_test_app';
    runtime.password = process.env.DB_RUNTIME_PASSWORD ?? '';
    Object.assign(process.env, {
      NODE_ENV: 'test',
      DATABASE_URL: runtime.toString(),
      JWT_SECRET: secret,
      JWT_EXPIRES_IN: '15m',
      REDIS_URL: 'redis://127.0.0.1:6379',
      CORS_ORIGINS: 'http://localhost:3001',
      LOG_LEVEL: 'error',
    });
    const { AppModule } = jest.requireActual<
      typeof import('../../src/app.module')
    >('../../src/app.module');
    const { configureApplication } = jest.requireActual<
      typeof import('../../src/config/configure-application')
    >('../../src/config/configure-application');
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication<NestExpressApplication>({
      bodyParser: false,
    });
    configureApplication(app);
    await app.init();
    const adminEmail = `${randomUUID()}@example.invalid`;
    adminId = (
      await pool.query(
        "INSERT INTO users(email,password_hash,role) VALUES ($1,$2,'ADMIN') RETURNING id",
        [adminEmail, await hash(password, 12)],
      )
    ).rows[0].id as string;
    const login = await request(app.getHttpServer())
      .post(`${prefix}/auth/login`)
      .send({ email: adminEmail, password })
      .expect(200);
    adminToken = login.body.data.accessToken;
    email = `${randomUUID()}@example.invalid`;
  }, 60000);
  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });
  const http = () => request(app.getHttpServer());

  it('requires authentication by default and leaves health public', async () => {
    await http().get(`${prefix}/users/me`).expect(401);
    await http().get(`${prefix}/health/live`).expect(200);
  });
  it('registers only a patient, normalizes email and hashes password atomically', async () => {
    const response = await http()
      .post(`${prefix}/auth/register`)
      .send({
        email: ` ${email.toUpperCase()} `,
        password,
        fullName: ' Synthetic Patient ',
        birthDate: '2000-02-29',
        phoneNumber: '12345',
      })
      .expect(201);
    patientId = response.body.data.id;
    expect(response.body.data).toMatchObject({
      email,
      role: 'PATIENT',
      isActive: true,
      patient: { fullName: 'Synthetic Patient', birthDate: '2000-02-29' },
    });
    expect(JSON.stringify(response.body)).not.toMatch(/password|Hash/);
    const stored = (
      await pool.query('SELECT password_hash FROM users WHERE id=$1', [
        patientId,
      ])
    ).rows[0].password_hash as string;
    expect(stored).not.toBe(password);
    expect(getRounds(stored)).toBe(12);
    expect(await compare(password, stored)).toBe(true);
  });
  it('rejects normalized duplicates, privilege injection and invalid dates/UTF-8 passwords', async () => {
    const duplicate = await http()
      .post(`${prefix}/auth/register`)
      .send({ email: email.toUpperCase(), password, fullName: 'Duplicate' })
      .expect(409);
    expect(duplicate.body.code).toBe('EMAIL_ALREADY_EXISTS');
    for (const extra of [
      { role: 'ADMIN' },
      { birthDate: '2000-02-30' },
      { password: '🔥'.repeat(19) },
    ]) {
      await http()
        .post(`${prefix}/auth/register`)
        .send({
          email: `${randomUUID()}@example.invalid`,
          password,
          fullName: 'Invalid',
          ...extra,
        })
        .expect(400);
    }
    expect(
      (
        await pool.query(
          'SELECT count(*)::int AS total FROM patients WHERE user_id=$1',
          [patientId],
        )
      ).rows[0].total,
    ).toBe(1);
  });
  it('logs in and returns safe profile with an expiring bearer token', async () => {
    const result = await http()
      .post(`${prefix}/auth/login`)
      .send({ email: ` ${email.toUpperCase()} `, password })
      .expect(200);
    patientToken = result.body.data.accessToken;
    expect(result.body.data).toMatchObject({
      expiresIn: 900,
      tokenType: 'Bearer',
    });
    const claims = signer.verify<{ sub: string; exp: number; iat: number }>(
      patientToken,
    );
    expect(claims.sub).toBe(patientId);
    expect(claims.exp - claims.iat).toBe(900);
    await http()
      .get(`${prefix}/auth/profile`)
      .auth(patientToken, { type: 'bearer' })
      .expect(200);
    const me = await http()
      .get(`${prefix}/users/me`)
      .auth(patientToken, { type: 'bearer' })
      .expect(200);
    expect(me.body.data.id).toBe(patientId);
    expect(JSON.stringify(me.body)).not.toContain('passwordHash');
  });
  it('uses the same credential error for unknown email and incorrect password', async () => {
    for (const input of [
      { email, password: 'incorrect-password' },
      { email: `${randomUUID()}@example.invalid`, password },
    ]) {
      const result = await http()
        .post(`${prefix}/auth/login`)
        .send(input)
        .expect(401);
      expect(result.body.code).toBe('INVALID_CREDENTIALS');
      expect(result.body.message).toBe('Invalid email or password');
    }
  });
  it('rejects tampered, expired, missing-expiry, wrong-audience and nonexisting-subject tokens', async () => {
    const tokens = [
      `${patientToken}tampered`,
      signer.sign({}, { subject: patientId, expiresIn: -1 }),
      new JwtService({ secret }).sign({
        sub: patientId,
        iss: 'medislot-api',
        aud: 'medislot-api',
      }),
      signer.sign({}, { subject: patientId, audience: 'different-api' }),
      signer.sign({}, { subject: randomUUID() }),
      signer.sign({}, { subject: patientId, algorithm: 'HS384' }),
    ];
    for (const token of tokens)
      await http()
        .get(`${prefix}/users/me`)
        .auth(token, { type: 'bearer' })
        .expect(401);
  });
  it('enforces RBAC from the database and protects own profile fields', async () => {
    const forgedRole = signer.sign({ role: 'ADMIN' }, { subject: patientId });
    await http()
      .get(`${prefix}/users`)
      .auth(forgedRole, { type: 'bearer' })
      .expect(403);
    await http()
      .get(`${prefix}/users/${adminId}`)
      .auth(patientToken, { type: 'bearer' })
      .expect(403);
    for (const fields of [
      { role: 'ADMIN' },
      { isActive: false },
      { passwordHash: 'injected' },
      { fullName: null },
    ]) {
      await http()
        .patch(`${prefix}/users/me`)
        .auth(patientToken, { type: 'bearer' })
        .send(fields)
        .expect(400);
    }
    const result = await http()
      .patch(`${prefix}/users/me`)
      .auth(patientToken, { type: 'bearer' })
      .send({ fullName: 'Updated Patient', phoneNumber: '67890' })
      .expect(200);
    expect(result.body.data.patient.fullName).toBe('Updated Patient');
    expect(
      (await pool.query('SELECT role FROM users WHERE id=$1', [patientId]))
        .rows[0].role,
    ).toBe('PATIENT');
  });
  it('supports admin pagination/detail and rejects self-deactivation and role escalation', async () => {
    const result = await http()
      .get(`${prefix}/users?page=1&limit=2`)
      .auth(adminToken, { type: 'bearer' })
      .expect(200);
    expect(result.body.data).toHaveLength(2);
    expect(result.body.meta).toMatchObject({ page: 1, limit: 2 });
    expect(JSON.stringify(result.body)).not.toContain('passwordHash');
    await http()
      .get(`${prefix}/users/${patientId}`)
      .auth(adminToken, { type: 'bearer' })
      .expect(200);
    await http()
      .get(`${prefix}/users/${randomUUID()}`)
      .auth(adminToken, { type: 'bearer' })
      .expect(404);
    await http()
      .get(`${prefix}/users/not-a-uuid`)
      .auth(adminToken, { type: 'bearer' })
      .expect(400);
    await http()
      .get(`${prefix}/users?limit=101`)
      .auth(adminToken, { type: 'bearer' })
      .expect(400);
    const self = await http()
      .patch(`${prefix}/users/${adminId}`)
      .auth(adminToken, { type: 'bearer' })
      .send({ isActive: false })
      .expect(409);
    expect(self.body.code).toBe('SELF_DEACTIVATION_NOT_ALLOWED');
    await http()
      .patch(`${prefix}/users/${patientId}`)
      .auth(adminToken, { type: 'bearer' })
      .send({ role: 'ADMIN' })
      .expect(400);
  });
  it('deactivation rejects existing tokens and login; reactivation restores access', async () => {
    await http()
      .patch(`${prefix}/users/${patientId}`)
      .auth(adminToken, { type: 'bearer' })
      .send({ isActive: false })
      .expect(200);
    await http()
      .get(`${prefix}/users/me`)
      .auth(patientToken, { type: 'bearer' })
      .expect(401);
    const result = await http()
      .post(`${prefix}/auth/login`)
      .send({ email, password })
      .expect(401);
    expect(result.body.code).toBe('INVALID_CREDENTIALS');
    await http()
      .patch(`${prefix}/users/${patientId}`)
      .auth(adminToken, { type: 'bearer' })
      .send({ isActive: true })
      .expect(200);
    await http()
      .get(`${prefix}/users/me`)
      .auth(patientToken, { type: 'bearer' })
      .expect(200);
  });
  it('permits doctor identity/profile but denies user administration and patient-only fields', async () => {
    const id = (
      await pool.query(
        "INSERT INTO users(email,password_hash,role) VALUES ($1,$2,'DOCTOR') RETURNING id",
        [`${randomUUID()}@example.invalid`, await hash(password, 12)],
      )
    ).rows[0].id as string;
    const speciality = (
      await pool.query(
        'INSERT INTO specialities(name) VALUES ($1) RETURNING id',
        [`Auth test ${randomUUID()}`],
      )
    ).rows[0].id as string;
    await pool.query(
      'INSERT INTO doctors(user_id,full_name,speciality_id,license_number) VALUES ($1,$2,$3,$4)',
      [id, 'Synthetic Doctor', speciality, randomUUID()],
    );
    const token = signer.sign({}, { subject: id });
    await http()
      .get(`${prefix}/users/me`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    await http()
      .get(`${prefix}/users`)
      .auth(token, { type: 'bearer' })
      .expect(403);
    await http()
      .patch(`${prefix}/users/me`)
      .auth(token, { type: 'bearer' })
      .send({ birthDate: '2000-01-01' })
      .expect(400);
    const result = await http()
      .patch(`${prefix}/users/me`)
      .auth(token, { type: 'bearer' })
      .send({ fullName: 'Updated Doctor' })
      .expect(200);
    expect(result.body.data.doctor.fullName).toBe('Updated Doctor');
  });
  it('throttles repeated invalid logins before bcrypt work', async () => {
    let limited = false;
    for (let count = 0; count < 11; count++) {
      const response = await http()
        .post(`${prefix}/auth/login`)
        .send({ email: 'invalid-email', password });
      expect([400, 429]).toContain(response.status);
      if (response.status === 429) {
        limited = true;
        break;
      }
    }
    expect(limited).toBe(true);
    const result = await http()
      .post(`${prefix}/auth/login`)
      .send({ email, password })
      .expect(429);
    expect(result.body.code).toBe('RATE_LIMIT_EXCEEDED');
  });

  it('fails closed with 503 on a database connection failure without disclosing credentials', async () => {
    const spy = jest
      .spyOn(app.get(DatabaseService).client.user, 'findUnique')
      .mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('private-connection-string', {
          code: 'P1001',
          clientVersion: '6.19.3',
        }),
      );
    try {
      const result = await http()
        .get(`${prefix}/users/me`)
        .auth(patientToken, { type: 'bearer' })
        .expect(503);
      expect(result.body.code).toBe('DATABASE_UNAVAILABLE');
      expect(JSON.stringify(result.body)).not.toContain(
        'private-connection-string',
      );
    } finally {
      spy.mockRestore();
    }
  });
});
