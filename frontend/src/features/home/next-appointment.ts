import type { request } from '../../api/client';
import type { Appointment } from '../../api/types';
import { queryString } from '../../api/client';

// The current API orders by creation date, so page one is not necessarily
// the nearest appointment. Keep only the nearest candidate while paging.
export async function loadNextAppointment(
  api: typeof request,
  signal: AbortSignal,
): Promise<Appointment | null> {
  const now = Date.now();
  let nearest: Appointment | null = null;
  let page = 1;
  let totalPages: number;
  do {
    const result = await api<Appointment[]>(
      `/appointments/me${queryString({ status: 'CONFIRMED', page, limit: 100 })}`,
      { signal },
    );
    for (const appointment of result.data) {
      const start = new Date(appointment.startTime).getTime();
      if (
        appointment.status === 'CONFIRMED' &&
        start > now &&
        (!nearest || start < new Date(nearest.startTime).getTime())
      )
        nearest = appointment;
    }
    totalPages = result.meta?.totalPages ?? 1;
    page++;
  } while (page <= totalPages);
  return nearest;
}
