import { randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import pg from 'pg';

export async function prepareFixture() {
  const source = process.env.TEST_DATABASE_URL;
  if (
    !source ||
    !/^medislot(?:_[a-z0-9]+)*_test$/.test(new URL(source).pathname.slice(1))
  )
    throw new Error('Dedicated TEST_DATABASE_URL owner connection required');
  const suffix = randomUUID().replaceAll('-', '');
  const name = `medislot_benchmark_${suffix}_test`;
  const adminUrl = new URL(source);
  adminUrl.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
  } finally {
    await admin.end();
  }
  const owner = new URL(source);
  owner.pathname = `/${name}`;
  const role = `medislot_bench_${suffix}`,
    password = randomBytes(24).toString('hex');
  const env = {
    ...process.env,
    DATABASE_URL: owner.toString(),
    MIGRATION_DATABASE_URL: owner.toString(),
    DB_RUNTIME_ROLE: role,
    DB_RUNTIME_PASSWORD: password,
  };
  for (const script of [
    'scripts/migrate.mjs',
    'scripts/provision-runtime.mjs',
  ]) {
    const result = spawnSync(process.execPath, [script], {
      env,
      stdio: 'pipe',
      encoding: 'utf8',
    });
    if (result.status !== 0)
      throw new Error(
        `Benchmark ${script} failed (${result.error?.code ?? result.status}); output withheld`,
      );
  }
  const client = new pg.Client({ connectionString: owner.toString() });
  await client.connect();
  try {
    await client.query('BEGIN');
    const speciality = (
      await client.query(
        "INSERT INTO specialities(name) VALUES ('Synthetic Benchmark General Practice') RETURNING id",
      )
    ).rows[0].id;
    const doctorUsers = (
      await client.query(
        "INSERT INTO users(email,password_hash,role) SELECT 'doctor-'||n||'@example.invalid','synthetic-not-login-hash','DOCTOR' FROM generate_series(1,100)n RETURNING id",
      )
    ).rows.map((row) => row.id);
    const doctors = (
      await client.query(
        "INSERT INTO doctors(user_id,full_name,speciality_id,license_number) SELECT id,'Synthetic Benchmark Doctor '||n,$2::uuid,'SYNTHETIC-'||n FROM unnest($1::uuid[]) WITH ORDINALITY AS u(id,n) RETURNING id",
        [doctorUsers, speciality],
      )
    ).rows.map((row) => row.id);
    const patients = (
      await client.query(
        "WITH u AS (INSERT INTO users(email,password_hash,role) SELECT 'patient-'||n||'@example.invalid','synthetic-not-login-hash','PATIENT' FROM generate_series(1,20)n RETURNING id) INSERT INTO patients(user_id,full_name) SELECT id,'Synthetic Benchmark Patient' FROM u RETURNING id,user_id",
      )
    ).rows;
    await client.query(
      "INSERT INTO schedules(doctor_id,start_time,end_time,status) SELECT doctor,starts,starts+interval '30 minutes',CASE WHEN n<=10 THEN 'BOOKED' ELSE 'AVAILABLE' END::schedule_status FROM unnest($1::uuid[])doctor CROSS JOIN generate_series(1,30)n CROSS JOIN LATERAL (SELECT CASE WHEN n<=10 THEN date_trunc('day',now())-interval '10 days'+n*interval '1 hour' ELSE date_trunc('day',now())+interval '7 days'+(n-10)*interval '1 hour' END AS starts)s",
      [doctors],
    );
    await client.query(
      "INSERT INTO appointments(patient_id,schedule_id,status) SELECT ($1::uuid[])[1+((n-1)%20)::int],id,'COMPLETED' FROM (SELECT id,row_number() OVER(ORDER BY doctor_id,start_time) AS n FROM schedules WHERE status='BOOKED')s",
      [patients.map((row) => row.id)],
    );
    await client.query(
      "INSERT INTO appointment_audits(appointment_id,actor_user_id,action,previous_status,new_status,new_schedule_id) SELECT a.id,p.user_id,'CREATED',NULL,'CONFIRMED',a.schedule_id FROM appointments a JOIN patients p ON p.id=a.patient_id",
    );
    await client.query(
      "INSERT INTO appointment_audits(appointment_id,actor_user_id,action,previous_status,new_status,new_schedule_id) SELECT a.id,d.user_id,'COMPLETED','CONFIRMED','COMPLETED',a.schedule_id FROM appointments a JOIN schedules s ON s.id=a.schedule_id JOIN doctors d ON d.id=s.doctor_id",
    );
    await client.query('COMMIT');
    const counts = await client.query(
      'SELECT (SELECT count(*)::int FROM doctors) AS doctors,(SELECT count(*)::int FROM schedules) AS slots,(SELECT count(*)::int FROM appointments) AS history',
    );
    if (
      counts.rows[0].doctors !== 100 ||
      counts.rows[0].slots !== 3000 ||
      counts.rows[0].history !== 1000
    )
      throw new Error('Reference dataset count mismatch');
    const slots = (
      await client.query(
        "SELECT id FROM schedules WHERE status='AVAILABLE' ORDER BY doctor_id,start_time",
      )
    ).rows.map((row) => row.id);
    const runtime = new URL(owner);
    runtime.username = role;
    runtime.password = password;
    return {
      client,
      name,
      runtimeUrl: runtime.toString(),
      doctors,
      patients,
      slots,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    await client.end();
    throw error;
  }
}
