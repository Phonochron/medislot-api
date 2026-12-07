import type { SchemaObject } from '@nestjs/swagger';
import { schemaRef } from './api-endpoint';
import { errorCodes } from './error-codes';

const text: SchemaObject = { type: 'string' };
const uuid: SchemaObject = { type: 'string', format: 'uuid' };
const timestamp: SchemaObject = { type: 'string', format: 'date-time' };
const nullableText: SchemaObject = { type: 'string', nullable: true };
const record = (
  properties: SchemaObject['properties'],
  required = Object.keys(properties ?? {}),
): SchemaObject => ({ type: 'object', properties, required });
const dates = { createdAt: timestamp, updatedAt: timestamp };
const identity = { id: uuid, fullName: text };
const speciality = record({ id: uuid, name: text, description: nullableText });

// Explicit public/private projections match Prisma selectors and serialize dates as ISO strings.
export const responseSchemas: Record<string, SchemaObject> = {
  NextAppointment: record({
    appointment: { allOf: [schemaRef('Appointment')], nullable: true },
  }),
  PaginationMeta: record({
    page: { type: 'integer', minimum: 1 },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
    total: { type: 'integer', minimum: 0 },
    totalPages: { type: 'integer', minimum: 0 },
  }),
  ErrorResponse: record({
    success: { type: 'boolean', enum: [false] },
    statusCode: { type: 'integer' },
    code: { type: 'string', enum: errorCodes },
    message: { oneOf: [text, { type: 'array', items: text }] },
    requestId: uuid,
  }),
  Speciality: record({ ...speciality.properties, ...dates }),
  DoctorPublic: record({
    ...identity,
    bio: nullableText,
    ...dates,
    speciality,
  }),
  DoctorPrivate: record({
    ...identity,
    bio: nullableText,
    ...dates,
    speciality,
    userId: uuid,
    licenseNumber: text,
    user: record({
      email: { type: 'string', format: 'email' },
      isActive: { type: 'boolean' },
    }),
  }),
  Patient: record({
    ...identity,
    birthDate: { type: 'string', format: 'date', nullable: true },
    phoneNumber: nullableText,
  }),
  User: record({
    id: uuid,
    email: { type: 'string', format: 'email' },
    role: { type: 'string', enum: ['PATIENT', 'DOCTOR', 'ADMIN'] },
    isActive: { type: 'boolean' },
    ...dates,
    patient: { allOf: [schemaRef('Patient')], nullable: true },
    doctor: {
      ...record({ ...identity, specialityId: uuid, bio: nullableText }),
      nullable: true,
    },
  }),
  Login: record({
    accessToken: {
      type: 'string',
      description: 'Short-lived JWT; never log or persist in Swagger UI',
    },
    tokenType: { type: 'string', enum: ['Bearer'] },
    expiresIn: { type: 'integer', example: 900 },
    user: schemaRef('User'),
  }),
  Schedule: record({
    id: uuid,
    doctorId: uuid,
    startTime: timestamp,
    endTime: timestamp,
    status: { type: 'string', enum: ['AVAILABLE', 'BOOKED', 'UNAVAILABLE'] },
    ...dates,
  }),
  Appointment: record({
    id: uuid,
    patientId: uuid,
    scheduleId: uuid,
    startTime: timestamp,
    endTime: timestamp,
    reason: nullableText,
    status: {
      type: 'string',
      enum: ['CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW'],
    },
    ...dates,
    patient: record(identity),
    schedule: record({
      id: uuid,
      doctorId: uuid,
      doctor: record({
        ...identity,
        speciality: record({ id: uuid, name: text }),
      }),
    }),
  }),
  LiveHealth: record({ status: { type: 'string', enum: ['ok'] } }),
  ReadyHealth: record({
    status: { type: 'string', enum: ['ok', 'degraded'] },
    dependencies: record({
      database: { type: 'string', enum: ['up'] },
      redis: { type: 'string', enum: ['up', 'down'] },
    }),
  }),
};
