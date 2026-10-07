import { ServiceUnavailableException } from '@nestjs/common';

export function isTransientTransactionError(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('code' in error)) return false;
  if (error.code === 'P2034') return true;
  if (error.code === '40001' || error.code === '40P01') return true;
  if (error.code !== 'P2010' || !('meta' in error)) return false;
  const meta = error.meta;
  return (
    !!meta &&
    typeof meta === 'object' &&
    'code' in meta &&
    (meta.code === '40001' || meta.code === '40P01')
  );
}

// Retry the entire transaction only after it rolled back. Callbacks must not
// send notifications or perform external side effects before their commit.
export async function withTransactionRetry<T>(
  operation: () => Promise<T>,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (!isTransientTransactionError(error)) throw error;
      if (attempt === 3)
        throw new ServiceUnavailableException({
          code: 'TRANSACTION_RETRY_EXHAUSTED',
          message: 'Transaction could not be completed',
        });
      await new Promise((resolve) => setTimeout(resolve, 20 * attempt));
    }
  }
}
