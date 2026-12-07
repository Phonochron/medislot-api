import { describe, expect, it } from 'vitest';
import type { request } from '../../api/client';
import type { Appointment, Envelope } from '../../api/types';
import { loadNextAppointment } from './next-appointment';

const appointment = (
  id: string,
  hours: number,
  status: Appointment['status'] = 'CONFIRMED',
): Appointment => ({
  id,
  status,
  reason: null,
  scheduleId: `slot-${id}`,
  startTime: new Date(Date.now() + hours * 3600000).toISOString(),
  endTime: new Date(Date.now() + hours * 3600000 + 1800000).toISOString(),
  schedule: {
    doctor: {
      id: 'doctor',
      fullName: 'Dokter Demo',
      bio: null,
      speciality: { id: 'general', name: 'Umum' },
    },
  },
  patient: { id: 'patient', fullName: 'Pasien Demo' },
});

function pagedApi(pages: Appointment[][], failPage?: number) {
  const calls: string[] = [];
  const api: typeof request = async <T>(path: string, options = {}) => {
    calls.push(path);
    expect(options).toHaveProperty('signal');
    const page = Number(
      new URL(path, 'https://example.invalid').searchParams.get('page'),
    );
    if (page === failPage) throw new Error('Synthetic page failure');
    return {
      success: true,
      message: 'Synthetic',
      data: pages[page - 1],
      meta: {
        page,
        limit: 100,
        total: pages.flat().length,
        totalPages: pages.length,
      },
    } as Envelope<T>;
  };
  return { api, calls };
}

describe('nearest appointment from creation-ordered pages', () => {
  it('examines later pages and excludes past and terminal appointments', async () => {
    const nearest = appointment('nearest', 3);
    const { api, calls } = pagedApi([
      [appointment('later', 24), appointment('past', -1)],
      [appointment('cancelled', 1, 'CANCELLED'), nearest],
      [
        appointment('completed', 2, 'COMPLETED'),
        appointment('no-show', 2, 'NO_SHOW'),
      ],
    ]);
    expect(
      await loadNextAppointment(api, new AbortController().signal),
    ).toEqual(nearest);
    expect(calls).toHaveLength(3);
    expect(calls[0]).toContain('status=CONFIRMED&page=1&limit=100');
  });
  it('returns null when there is no future confirmed appointment', async () => {
    const { api } = pagedApi([
      [appointment('past', -1), appointment('cancelled', 2, 'CANCELLED')],
    ]);
    expect(
      await loadNextAppointment(api, new AbortController().signal),
    ).toBeNull();
  });
  it('does not misrepresent a partial read as a complete nearest result', async () => {
    const { api } = pagedApi(
      [[appointment('candidate', 24)], [appointment('nearer', 1)]],
      2,
    );
    await expect(
      loadNextAppointment(api, new AbortController().signal),
    ).rejects.toThrow('Synthetic page failure');
  });
});
