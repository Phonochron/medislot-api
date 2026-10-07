import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { Pool } from 'pg';
import { fixtures, integrationPool } from '../helpers/database-fixtures';

describe('Runtime database privileges', () => {
  let owner: Pool;
  let runtime: Pool;
  let publisher: Pool;
  beforeAll(() => {
    owner = integrationPool();
    const url = new URL(process.env.TEST_DATABASE_URL!);
    url.username = process.env.DB_RUNTIME_ROLE ?? 'medislot_test_app';
    url.password = process.env.DB_RUNTIME_PASSWORD ?? '';
    runtime = new Pool({
      connectionString: url.toString(),
      connectionTimeoutMillis: 2000,
    });
    url.username =
      process.env.DB_PUBLISHER_ROLE ??
      `${process.env.DB_RUNTIME_ROLE ?? 'medislot_test_app'}_publisher`;
    url.password =
      process.env.DB_PUBLISHER_PASSWORD ??
      process.env.DB_RUNTIME_PASSWORD ??
      '';
    publisher = new Pool({
      connectionString: url.toString(),
      connectionTimeoutMillis: 2000,
    });
  });
  afterAll(async () => {
    await Promise.all([owner?.end(), runtime?.end(), publisher?.end()]);
  });

  it('can insert a booking and lets triggers lock/update its schedule', async () => {
    const f = await fixtures(owner);
    const slot = await f.slot();
    const record = (
      await runtime.query(
        'INSERT INTO appointments(patient_id,schedule_id) VALUES($1,$2) RETURNING *',
        [f.patientId, slot],
      )
    ).rows[0];
    expect(record.start_time.toISOString()).toBe('2035-01-01T10:00:00.000Z');
    await expect(
      runtime.query('DELETE FROM appointments WHERE id=$1', [record.id]),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('cannot alter schema, read migrations, modify audits or create a role', async () => {
    await expect(
      runtime.query('CREATE TABLE public.runtime_should_not_create(id int)'),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      runtime.query('SELECT * FROM "_prisma_migrations"'),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      runtime.query("UPDATE appointment_audits SET new_status='COMPLETED'"),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      runtime.query('DELETE FROM appointment_audits'),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      runtime.query('CREATE ROLE runtime_should_not_create_role'),
    ).rejects.toMatchObject({ code: '42501' });
  });
  it('publisher can read/update outbox but cannot read patient data, alter appointments or insert events', async () => {
    await expect(
      publisher.query('SELECT count(*) FROM notification_outbox'),
    ).resolves.toBeDefined();
    await expect(
      publisher.query(
        "UPDATE notification_outbox SET status='PUBLISHED' WHERE false",
      ),
    ).resolves.toBeDefined();
    for (const sql of [
      'SELECT * FROM users',
      'SELECT * FROM patients',
      'SELECT * FROM appointments',
      "UPDATE appointments SET status='CANCELLED' WHERE false",
      'DELETE FROM notification_outbox WHERE false',
      "INSERT INTO notification_outbox(event_id,payload) VALUES(gen_random_uuid(),'{}')",
    ])
      await expect(publisher.query(sql)).rejects.toMatchObject({
        code: '42501',
      });
    await expect(
      runtime.query("UPDATE notification_outbox SET status='DEAD' WHERE false"),
    ).rejects.toMatchObject({ code: '42501' });
  });
});
