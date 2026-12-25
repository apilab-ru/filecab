import type { PrismaClient } from '../generated/prisma/client';

/** Check database availability. */
export async function isDatabaseReachable(
  database: Pick<PrismaClient, '$queryRaw'>,
): Promise<boolean> {
  try {
    await database.$queryRaw`SELECT 1`;

    return true;
  } catch {
    return false;
  }
}
