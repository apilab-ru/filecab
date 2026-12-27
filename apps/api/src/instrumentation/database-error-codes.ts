import type { DatabaseErrorCodes } from './models/database-error-codes';

const PRISMA_CODE = /^P\d{4}$/;

const SQL_STATE = /^[0-9A-Z]{5}$/;

const NETWORK_CODE = /^E[A-Z_]{2,30}$/;

const DRIVER_KIND = /^[A-Za-z]{1,40}$/;

/** Reads a property of an unknown value. */
function property(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

/** Returns the value only when it is a string with the expected code format. */
function matching(value: unknown, pattern: RegExp): string | undefined {
  return typeof value === 'string' && pattern.test(value) ? value : undefined;
}

/**
 * Reads the codes of a Prisma error or a driver adapter error. It never returns the message, the
 * query or the values, because they can contain private data.
 */
export function databaseErrorCodes(error: unknown): DatabaseErrorCodes | undefined {
  const code = property(error, 'code');
  const name = property(error, 'name');
  const prismaCode = matching(code, PRISMA_CODE);
  const isDriverError = name === 'DriverAdapterError';
  // Prisma keeps the network code as its own code when the adapter does not convert the error.
  const networkCode =
    name === 'PrismaClientKnownRequestError' ? matching(code, NETWORK_CODE) : undefined;

  if (!prismaCode && !networkCode && !isDriverError) return undefined;

  const driverError = isDriverError
    ? error
    : property(property(error, 'meta'), 'driverAdapterError');
  const cause = property(driverError, 'cause');

  return {
    prismaCode,
    driverCode: matching(property(cause, 'originalCode'), SQL_STATE) ?? networkCode,
    kind: matching(property(cause, 'kind'), DRIVER_KIND),
  };
}
