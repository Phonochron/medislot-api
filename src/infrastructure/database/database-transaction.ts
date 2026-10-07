import { Prisma, type PrismaClient } from '@prisma/client';
import { databaseOperation } from './database-operation';
import { withTransactionRetry } from './transaction-retry';

export function databaseTransaction<T>(
  client: PrismaClient,
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return databaseOperation(() =>
    withTransactionRetry(() =>
      client.$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        maxWait: 5000,
        timeout: 20000,
      }),
    ),
  );
}
