import type { Speciality } from '@prisma/client';
import { PaginatedResult } from '../../common/http/paginated-result';
type PublicDoctor = {
  id: string;
  fullName: string;
  bio: string | null;
  createdAt: Date;
  updatedAt: Date;
  speciality: { id: string; name: string; description: string | null };
};
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid cache record');
  return value as Record<string, unknown>;
}
function string(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Invalid cache string');
  return value;
}
function nullable(value: unknown): string | null {
  return value === null ? null : string(value);
}
function date(value: unknown): Date {
  const result = new Date(string(value));
  if (!Number.isFinite(result.getTime())) throw new Error('Invalid cache date');
  return result;
}
export function decodeDoctor(value: unknown): PublicDoctor {
  const row = record(value),
    speciality = record(row.speciality);
  return {
    id: string(row.id),
    fullName: string(row.fullName),
    bio: nullable(row.bio),
    createdAt: date(row.createdAt),
    updatedAt: date(row.updatedAt),
    speciality: {
      id: string(speciality.id),
      name: string(speciality.name),
      description: nullable(speciality.description),
    },
  };
}
export function decodeSpecialities(value: unknown): Speciality[] {
  if (!Array.isArray(value) || value.length > 1000)
    throw new Error('Invalid cache list');
  return value.map((value: unknown) => {
    const row = record(value);
    return {
      id: string(row.id),
      name: string(row.name),
      description: nullable(row.description),
      createdAt: date(row.createdAt),
      updatedAt: date(row.updatedAt),
    };
  });
}
export function decodeDirectory(value: unknown): PaginatedResult<PublicDoctor> {
  const row = record(value),
    meta = record(row.meta);
  if (!Array.isArray(row.data) || row.data.length > 100)
    throw new Error('Invalid cache directory');
  function integer(value: unknown): number {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
      throw new Error('Invalid cache pagination');
    return value;
  }
  return new PaginatedResult(row.data.map(decodeDoctor), {
    page: integer(meta.page),
    limit: integer(meta.limit),
    total: integer(meta.total),
    totalPages: integer(meta.totalPages),
  });
}
