import type { request } from '../../api/client';
import type { Appointment } from '../../api/types';
export async function loadNextAppointment(
  api: typeof request,
  signal: AbortSignal,
): Promise<Appointment | null> {
  const result = await api<{ appointment: Appointment | null }>(
    '/appointments/me/next',
    { signal },
  );
  return result.data.appointment;
}
