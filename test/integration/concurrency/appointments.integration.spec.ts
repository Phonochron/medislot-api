import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { Pool } from 'pg';
import { fixtures, integrationPool } from '../../helpers/database-fixtures';

describe('Database concurrency without Patient locks', () => {
  let pool: Pool;
  beforeAll(() => {
    pool = integrationPool();
  });
  afterAll(async () => {
    await pool?.end();
  });

  it('allows exactly one of 20 simultaneous active bookings for a slot', async () => {
    const f = await fixtures(pool);
    const slot = await f.slot();
    const patients = await Promise.all(
      Array.from({ length: 20 }, () => f.patient()),
    );
    const results = await Promise.allSettled(
      patients.map((patient) => f.appointment(slot, patient)),
    );
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      results.filter((result) => result.status === 'rejected'),
    ).toHaveLength(19);
    for (const result of results)
      if (result.status === 'rejected')
        expect(result.reason.constraint).toBe(
          'appointments_one_active_per_schedule',
        );
  });

  it('rejects concurrent patient overlap across different doctors', async () => {
    const f = await fixtures(pool);
    const first = await f.slot();
    const second = await f.slot(
      '2035-01-01T10:15Z',
      '2035-01-01T10:45Z',
      await f.doctor(),
    );
    const results = await Promise.allSettled([
      f.appointment(first),
      f.appointment(second),
    ]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      results.find((result) => result.status === 'rejected'),
    ).toMatchObject({
      reason: { constraint: 'appointments_patient_no_overlap' },
    });
  });

  it('schedule update waiting behind an insert sees committed history', async () => {
    const f = await fixtures(pool);
    const slot = await f.slot();
    const a = await pool.connect();
    const b = await pool.connect();
    try {
      await a.query('BEGIN');
      await a.query(
        'INSERT INTO appointments(patient_id,schedule_id) VALUES($1,$2)',
        [f.patientId, slot],
      );
      const pid = (await b.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
      const pending = b
        .query(
          "UPDATE schedules SET start_time=start_time+interval '1 day',end_time=end_time+interval '1 day' WHERE id=$1",
          [slot],
        )
        .then(
          () => ({ constraint: 'unexpected-success' }),
          (error) => error,
        );
      for (let attempt = 0; attempt < 100; attempt++) {
        const state = (
          await pool.query(
            'SELECT wait_event_type FROM pg_stat_activity WHERE pid=$1',
            [pid],
          )
        ).rows[0];
        if (state?.wait_event_type === 'Lock') break;
        if (attempt === 99)
          throw new Error('Concurrent updater did not wait on lock');
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      await a.query('COMMIT');
      expect(await pending).toMatchObject({
        constraint: 'schedules_has_active_appointment',
      });
    } finally {
      await a.query('ROLLBACK');
      a.release();
      b.release();
    }
  });

  it('repeatable-read stale writer cannot move a newly booked slot', async () => {
    const f = await fixtures(pool);
    const slot = await f.slot();
    const client = await pool.connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
      await client.query('SELECT id FROM schedules WHERE id=$1', [slot]);
      await f.appointment(slot);
      await expect(
        client.query(
          "UPDATE schedules SET start_time=start_time+interval '1 day',end_time=end_time+interval '1 day' WHERE id=$1",
          [slot],
        ),
      ).rejects.toMatchObject({ code: '40001' });
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  it('stale repeatable-read account writer cannot invalidate a new profile role', async () => {
    const f = await fixtures(pool);
    const account = await f.user('PATIENT');
    const client = await pool.connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
      await client.query('SELECT id FROM users WHERE id=$1', [account]);
      await pool.query(
        'INSERT INTO patients(user_id,full_name) VALUES($1,$2)',
        [account, 'Synthetic'],
      );
      await expect(
        client.query("UPDATE users SET role='ADMIN' WHERE id=$1", [account]),
      ).rejects.toMatchObject({ code: '40001' });
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
});
