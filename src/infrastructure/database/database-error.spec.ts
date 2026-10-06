import { describe, expect, it } from '@jest/globals';
import { databaseConflict } from './database-error';

describe('database error boundary', () => {
  it('maps named native exclusion constraints without exposing SQL', () => {
    const mapped = databaseConflict({
      code: '23P01',
      constraint: 'appointments_patient_no_overlap',
      detail: 'private data',
    });
    expect(mapped?.getStatus()).toBe(409);
    expect(mapped?.getResponse()).toEqual({
      code: 'PATIENT_TIME_CONFLICT',
      message: 'Database operation conflicts with current data',
    });
  });
  it('handles structured Prisma unique field metadata', () => {
    expect(
      databaseConflict({
        code: 'P2002',
        meta: { modelName: 'User', target: ['email'] },
      })?.getResponse(),
    ).toMatchObject({ code: 'EMAIL_ALREADY_EXISTS' });
  });
  it('does not parse free-form SQL errors or disguise internal constraints', () => {
    expect(
      databaseConflict({ message: 'appointments_patient_no_overlap' }),
    ).toBeUndefined();
    expect(
      databaseConflict({ constraint: 'appointments_snapshot_immutable' }),
    ).toBeUndefined();
  });
  it('maps doctor license collisions from nested user creation using structured metadata', () => {
    expect(
      databaseConflict({
        code: 'P2002',
        meta: { modelName: 'User', target: ['license_number'] },
      })?.getResponse(),
    ).toMatchObject({ code: 'LICENSE_ALREADY_EXISTS' });
  });
});
