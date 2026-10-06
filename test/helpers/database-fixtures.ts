import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';

export function integrationPool(): Pool {
  const url = process.env.TEST_DATABASE_URL;
  if (
    !url ||
    !/^medislot(?:_[a-z0-9]+)*_test$/.test(new URL(url).pathname.slice(1))
  ) {
    throw new Error(
      'TEST_DATABASE_URL must explicitly target a dedicated medislot*_test database',
    );
  }
  return new Pool({
    connectionString: url,
    max: 25,
    connectionTimeoutMillis: 2000,
    statement_timeout: 10000,
  });
}

export async function fixtures(pool: Pool) {
  const suffix = randomUUID();
  const speciality = (
    await pool.query(
      'INSERT INTO specialities(name) VALUES ($1) RETURNING id',
      [`Synthetic ${suffix}`],
    )
  ).rows[0].id as string;
  const user = async (role: string) =>
    (
      await pool.query(
        'INSERT INTO users(email,password_hash,role) VALUES ($1,$2,$3) RETURNING id',
        [`${randomUUID()}@example.invalid`, 'synthetic-not-a-login-hash', role],
      )
    ).rows[0].id as string;
  const doctor = async () =>
    (
      await pool.query(
        'INSERT INTO doctors(user_id,full_name,speciality_id,license_number) VALUES ($1,$2,$3,$4) RETURNING id',
        [await user('DOCTOR'), 'Synthetic Doctor', speciality, randomUUID()],
      )
    ).rows[0].id as string;
  const patient = async () =>
    (
      await pool.query(
        'INSERT INTO patients(user_id,full_name) VALUES ($1,$2) RETURNING id',
        [await user('PATIENT'), 'Synthetic Patient'],
      )
    ).rows[0].id as string;
  const doctorId = await doctor();
  const patientId = await patient();
  const slot = async (
    start = '2035-01-01T10:00:00Z',
    end = '2035-01-01T10:30:00Z',
    owner = doctorId,
  ) =>
    (
      await pool.query(
        'INSERT INTO schedules(doctor_id,start_time,end_time) VALUES($1,$2,$3) RETURNING id',
        [owner, start, end],
      )
    ).rows[0].id as string;
  const appointment = async (scheduleId: string, owner = patientId) =>
    (
      await pool.query(
        'INSERT INTO appointments(patient_id,schedule_id) VALUES($1,$2) RETURNING *',
        [owner, scheduleId],
      )
    ).rows[0];
  return { doctor, patient, user, slot, appointment, doctorId, patientId };
}
