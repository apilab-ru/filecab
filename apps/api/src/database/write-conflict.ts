/**
 * Tells whether a transaction failed because of a parallel write. A conflict at COMMIT comes from
 * the driver adapter without a Prisma code, only with its message.
 */
export function isWriteConflict(error: unknown): boolean {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };

  return code === 'P2034' || message === 'TransactionWriteConflict';
}
