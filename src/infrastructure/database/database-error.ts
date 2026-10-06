import { HttpException } from '@nestjs/common';

const constraintCodes: Record<string, string> = {
  users_email_key: 'EMAIL_ALREADY_EXISTS',
  doctors_license_number_key: 'LICENSE_ALREADY_EXISTS',
  specialities_name_key: 'SPECIALITY_ALREADY_EXISTS',
  schedules_doctor_no_overlap: 'SCHEDULE_TIME_CONFLICT',
  appointments_patient_no_overlap: 'PATIENT_TIME_CONFLICT',
  appointments_one_active_per_schedule: 'SLOT_UNAVAILABLE',
  schedules_has_active_appointment: 'SCHEDULE_HAS_ACTIVE_APPOINTMENT',
  schedules_has_history: 'SCHEDULE_HAS_HISTORY',
};

export function databaseConflict(error: unknown): HttpException | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  // Native PostgreSQL errors expose the constraint separately from SQL/messages.
  if ('constraint' in error && typeof error.constraint === 'string') {
    const code = constraintCodes[error.constraint];
    if (code)
      return new HttpException(
        { code, message: 'Database operation conflicts with current data' },
        409,
      );
  }
  // Prisma unique errors expose modelName and target fields instead of constraint.
  if (
    'code' in error &&
    error.code === 'P2002' &&
    'meta' in error &&
    typeof error.meta === 'object' &&
    error.meta !== null
  ) {
    const meta = error.meta as { modelName?: string; target?: unknown };
    const target = Array.isArray(meta.target)
      ? meta.target.join(',')
      : meta.target;
    const unique: Record<string, string> = {
      'User:email': 'EMAIL_ALREADY_EXISTS',
      'Doctor:license_number': 'LICENSE_ALREADY_EXISTS',
      'Doctor:licenseNumber': 'LICENSE_ALREADY_EXISTS',
      // A nested User.create({ doctor: { create: ... } }) reports the root model.
      'User:license_number': 'LICENSE_ALREADY_EXISTS',
      'User:licenseNumber': 'LICENSE_ALREADY_EXISTS',
      'Speciality:name': 'SPECIALITY_ALREADY_EXISTS',
      'Appointment:schedule_id': 'SLOT_UNAVAILABLE',
      'Appointment:scheduleId': 'SLOT_UNAVAILABLE',
    };
    const code =
      typeof target === 'string'
        ? (constraintCodes[target] ?? unique[`${meta.modelName}:${target}`])
        : undefined;
    if (code)
      return new HttpException(
        { code, message: 'Database operation conflicts with current data' },
        409,
      );
  }
  // Unknown failures, including raw SQL errors without structured constraint,
  // fail closed as INTERNAL_ERROR; never infer business codes from free-form SQL.
  return undefined;
}
