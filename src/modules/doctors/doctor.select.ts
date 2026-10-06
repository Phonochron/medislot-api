import { Prisma } from '@prisma/client';
export const publicDoctorSelect = {
  id: true,
  fullName: true,
  bio: true,
  createdAt: true,
  updatedAt: true,
  speciality: { select: { id: true, name: true, description: true } },
} satisfies Prisma.DoctorSelect;
export const privateDoctorSelect = {
  ...publicDoctorSelect,
  userId: true,
  licenseNumber: true,
  user: { select: { email: true, isActive: true } },
} satisfies Prisma.DoctorSelect;
