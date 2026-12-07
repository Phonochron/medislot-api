import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, errorMessage, queryString, request } from './client';
afterEach(() => vi.unstubAllGlobals());
describe('Patient API boundary', () => {
  it('normalizes optional filters without corrupting names', () => {
    expect(
      queryString({ name: 'A & B', page: 2, status: undefined, empty: '' }),
    ).toBe('?name=A+%26+B&page=2');
  });
  it('does not send or persist browser cookies and only sets an explicit bearer token', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ success: true, data: [] })),
      );
    vi.stubGlobal('fetch', fetcher);
    await request('/appointments/me', { token: 'synthetic-test-token' });
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({
      credentials: 'omit',
      cache: 'no-store',
      headers: { Authorization: 'Bearer synthetic-test-token' },
    });
  });
  it('maps conflict codes without displaying backend details', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: 'SLOT_UNAVAILABLE',
            message: 'private-sql-detail',
          }),
          { status: 409 },
        ),
      ),
    );
    try {
      await request('/appointments', {
        method: 'POST',
        body: { scheduleId: 'synthetic' },
      });
      throw new Error('should reject');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect(errorMessage(error)).toContain('pilih jadwal lain');
      expect(errorMessage(error)).not.toContain('private-sql-detail');
    }
  });
  it('distinguishes uncertain mutation outcomes from safe read retries', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('private-network-details')),
    );
    await expect(
      request('/appointments', { method: 'POST', body: {} }),
    ).rejects.toMatchObject({ code: 'RESULT_UNKNOWN' });
    await expect(request('/doctors')).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    });
  });
  it('rejects HTML or malformed success responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('<html>login</html>')),
    );
    await expect(request('/doctors')).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });
});
