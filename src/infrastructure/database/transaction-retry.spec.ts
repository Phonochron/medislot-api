import { describe, expect, it, jest } from '@jest/globals';
import {
  isTransientTransactionError,
  withTransactionRetry,
} from './transaction-retry';

describe('Bounded transaction retries', () => {
  it.each([
    { code: 'P2034' },
    { code: '40001' },
    { code: '40P01' },
    { code: 'P2010', meta: { code: '40001' } },
    { code: 'P2010', meta: { code: '40P01' } },
  ])('recognizes structured transient error %j', (error) => {
    expect(isTransientTransactionError(error)).toBe(true);
  });
  it.each([
    null,
    { message: 'deadlock 40P01' },
    { code: 'P2010', meta: { message: '40001' } },
    { code: 'P2002' },
    { code: '23P01' },
    { code: '23505' },
    { code: 'P2028' },
  ])('never retries business, timeout or unknown errors %j', async (error) => {
    const operation = jest.fn<() => Promise<void>>().mockRejectedValue(error);
    await expect(withTransactionRetry(operation)).rejects.toBe(error);
    expect(operation).toHaveBeenCalledTimes(1);
  });
  it('reruns the callback until success, at most three attempts', async () => {
    const operation = jest
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce({ code: 'P2034' })
      .mockRejectedValueOnce({ code: 'P2010', meta: { code: '40001' } })
      .mockResolvedValue('committed');
    await expect(withTransactionRetry(operation)).resolves.toBe('committed');
    expect(operation).toHaveBeenCalledTimes(3);
  });
  it('returns a stable 503 when the third attempt fails', async () => {
    const operation = jest
      .fn<() => Promise<void>>()
      .mockRejectedValue({ code: '40P01' });
    await expect(withTransactionRetry(operation)).rejects.toMatchObject({
      response: { code: 'TRANSACTION_RETRY_EXHAUSTED' },
      status: 503,
    });
    expect(operation).toHaveBeenCalledTimes(3);
  });
});
