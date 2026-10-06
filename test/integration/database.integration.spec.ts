import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { Pool } from 'pg';
import { PrismaClient } from '@prisma/client';
import { fixtures, integrationPool } from '../helpers/database-fixtures';

describe('PostgreSQL migration integrity (real database, direct SQL)', () => {
  let pool: Pool;
  beforeAll(() => {
    pool = integrationPool();
  });
  afterAll(async () => {
    await pool?.end();
  });

  it('installs btree_gist and named constraints', async () => {
    expect(
      (
        await pool.query(
          "SELECT extname FROM pg_extension WHERE extname='btree_gist'",
        )
      ).rowCount,
    ).toBe(1);
    const names = (
      await pool.query(
        "SELECT conname FROM pg_constraint WHERE conname IN ('schedules_doctor_no_overlap','appointments_patient_no_overlap')",
      )
    ).rows.map((row) => row.conname);
    expect(names).toHaveLength(2);
  });

  it('supports Prisma creation without client-supplied snapshot values', async () => {
    const f = await fixtures(pool);
    const client = new PrismaClient({
      datasources: { db: { url: process.env.TEST_DATABASE_URL! } },
    });
    try {
      const created = await client.appointment.create({
        data: { patientId: f.patientId, scheduleId: await f.slot() },
      });
      expect(created.startTime.toISOString()).toBe('2035-01-01T10:00:00.000Z');
      expect(created.endTime.toISOString()).toBe('2035-01-01T10:30:00.000Z');
    } finally {
      await client.$disconnect();
    }
  });

  it('normalizes email and rejects case-insensitive duplicates', async () => {
    const f = await fixtures(pool);
    const id = await f.user('ADMIN');
    const email = ` Mixed.${id}@Example.Invalid `;
    await pool.query('UPDATE users SET email=$1 WHERE id=$2', [email, id]);
    await expect(
      pool.query('INSERT INTO users(email,password_hash) VALUES($1,$2)', [
        email.trim().toLowerCase(),
        'synthetic',
      ]),
    ).rejects.toMatchObject({ code: '23505', constraint: 'users_email_key' });
  });

  it('rejects invalid/overlapping schedules and permits adjacent slots', async () => {
    const f = await fixtures(pool);
    await expect(
      f.slot('2035-01-01T10:00Z', '2035-01-01T09:00Z'),
    ).rejects.toMatchObject({
      code: '23514',
      constraint: 'schedules_positive_interval',
    });
    await f.slot();
    await expect(
      f.slot('2035-01-01T10:15Z', '2035-01-01T10:45Z'),
    ).rejects.toMatchObject({
      code: '23P01',
      constraint: 'schedules_doctor_no_overlap',
    });
    await expect(
      f.slot('2035-01-01T10:30Z', '2035-01-01T11:00Z'),
    ).resolves.toBeDefined();
  });

  it('rejects simultaneous doctor schedule overlap', async () => {
    const f = await fixtures(pool);
    const results = await Promise.allSettled([f.slot(), f.slot()]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      results.find((result) => result.status === 'rejected'),
    ).toMatchObject({ reason: { constraint: 'schedules_doctor_no_overlap' } });
  });

  it('copies snapshot, rejects direct changes and synchronizes reschedule', async () => {
    const f = await fixtures(pool);
    const first = await f.slot();
    const second = await f.slot('2035-01-01T11:00Z', '2035-01-01T11:30Z');
    const appointment = await f.appointment(first);
    expect(appointment.start_time.toISOString()).toBe(
      '2035-01-01T10:00:00.000Z',
    );
    await expect(
      pool.query(
        "UPDATE appointments SET start_time='2030-01-01' WHERE id=$1",
        [appointment.id],
      ),
    ).rejects.toMatchObject({ constraint: 'appointments_snapshot_immutable' });
    const updated = (
      await pool.query(
        'UPDATE appointments SET schedule_id=$1 WHERE id=$2 RETURNING *',
        [second, appointment.id],
      )
    ).rows[0];
    expect(updated.start_time.toISOString()).toBe('2035-01-01T11:00:00.000Z');
  });

  it('allows booking again after cancellation while retaining history', async () => {
    const f = await fixtures(pool);
    const slot = await f.slot();
    const first = await f.appointment(slot);
    await pool.query("UPDATE appointments SET status='CANCELLED' WHERE id=$1", [
      first.id,
    ]);
    await f.appointment(slot, await f.patient());
    expect(
      (
        await pool.query('SELECT id FROM appointments WHERE schedule_id=$1', [
          slot,
        ])
      ).rowCount,
    ).toBe(2);
    await expect(
      pool.query('DELETE FROM schedules WHERE id=$1', [slot]),
    ).rejects.toMatchObject({ constraint: 'schedules_has_active_appointment' });
    await pool.query(
      "UPDATE appointments SET status='CANCELLED' WHERE schedule_id=$1",
      [slot],
    );
    await expect(
      pool.query(
        "UPDATE schedules SET start_time=start_time+interval '1 day',end_time=end_time+interval '1 day' WHERE id=$1",
        [slot],
      ),
    ).rejects.toMatchObject({ constraint: 'schedules_has_history' });
  });

  it('retains old-slot history via append-only audit after reschedule', async () => {
    const f = await fixtures(pool);
    const oldSlot = await f.slot();
    const newSlot = await f.slot('2035-01-01T11:00Z', '2035-01-01T11:30Z');
    const appointment = await f.appointment(oldSlot);
    await pool.query('UPDATE appointments SET schedule_id=$1 WHERE id=$2', [
      newSlot,
      appointment.id,
    ]);
    const actor = await f.user('ADMIN');
    const audit = (
      await pool.query(
        "INSERT INTO appointment_audits(appointment_id,actor_user_id,action,new_status,old_schedule_id,new_schedule_id) VALUES($1,$2,'RESCHEDULED','CONFIRMED',$3,$4) RETURNING id",
        [appointment.id, actor, oldSlot, newSlot],
      )
    ).rows[0].id;
    await expect(
      pool.query('DELETE FROM appointment_audits WHERE id=$1', [audit]),
    ).rejects.toMatchObject({ constraint: 'audits_append_only' });
    await expect(
      pool.query(
        "UPDATE appointment_audits SET new_status='COMPLETED' WHERE id=$1",
        [audit],
      ),
    ).rejects.toMatchObject({ constraint: 'audits_append_only' });
    await expect(
      pool.query('DELETE FROM schedules WHERE id=$1', [oldSlot]),
    ).rejects.toMatchObject({ constraint: 'schedules_has_history' });
  });

  it('rejects mismatched profile roles and referenced deletes', async () => {
    const f = await fixtures(pool);
    const admin = await f.user('ADMIN');
    await expect(
      pool.query('INSERT INTO patients(user_id,full_name) VALUES($1,$2)', [
        admin,
        'Synthetic',
      ]),
    ).rejects.toMatchObject({ constraint: 'profiles_role_match' });
    await expect(
      pool.query(
        "UPDATE users SET role='ADMIN' WHERE id=(SELECT user_id FROM doctors WHERE id=$1)",
        [f.doctorId],
      ),
    ).rejects.toMatchObject({ constraint: 'profiles_role_match' });
    await expect(
      pool.query(
        'DELETE FROM users WHERE id=(SELECT user_id FROM doctors WHERE id=$1)',
        [f.doctorId],
      ),
    ).rejects.toMatchObject({ code: '23503' });
  });

  it('rolls back a conflicting reschedule without changing original snapshot', async () => {
    const f = await fixtures(pool);
    const oldSlot = await f.slot();
    const newSlot = await f.slot('2035-01-01T11:00Z', '2035-01-01T11:30Z');
    const original = await f.appointment(oldSlot);
    await f.appointment(newSlot, await f.patient());
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await expect(
        client.query('UPDATE appointments SET schedule_id=$1 WHERE id=$2', [
          newSlot,
          original.id,
        ]),
      ).rejects.toMatchObject({
        constraint: 'appointments_one_active_per_schedule',
      });
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
    const saved = (
      await pool.query('SELECT * FROM appointments WHERE id=$1', [original.id])
    ).rows[0];
    expect(saved.schedule_id).toBe(oldSlot);
    expect(saved.start_time).toEqual(original.start_time);
  });
});
