import { Prisma } from '@prisma/client';
export const scheduleSelect = {
  id: true,
  doctorId: true,
  startTime: true,
  endTime: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ScheduleSelect;
