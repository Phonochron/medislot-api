import { describe, expect, it, vi } from 'vitest';
import type { request } from '../../api/client';
import { loadNextAppointment } from './next-appointment';

describe('next appointment request', () => {
  it('uses one scoped request and propagates its abort signal', async () => {
    const signal = new AbortController().signal;
    const appointment = { id: 'nearest' };
    const api = vi.fn().mockResolvedValue({ data: { appointment } });
    await expect(
      loadNextAppointment(api as typeof request, signal),
    ).resolves.toEqual(appointment);
    expect(api).toHaveBeenCalledExactlyOnceWith('/appointments/me/next', {
      signal,
    });
  });
  it('returns null for an empty result and propagates errors', async () => {
    const api = vi.fn().mockResolvedValueOnce({ data: { appointment: null } });
    api.mockRejectedValueOnce(new Error('Unavailable'));
    const signal = new AbortController().signal;
    await expect(
      loadNextAppointment(api as typeof request, signal),
    ).resolves.toBeNull();
    await expect(
      loadNextAppointment(api as typeof request, signal),
    ).rejects.toThrow('Unavailable');
  });
});
