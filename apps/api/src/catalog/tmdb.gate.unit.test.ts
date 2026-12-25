import { ApiErrorCode } from '@filecab/contracts';
import { describe, expect, test } from 'vitest';
import type { PrismaClient } from '../generated/prisma/client';
import { TmdbCooldownGate } from './tmdb.gate';

/** Builds two gates, as two API instances, over one cooldown row. The limiter always permits. */
function setup() {
  let seconds = 0;
  const database = {
    $queryRaw: async () => (seconds > 0 ? [{ seconds }] : []),
    $executeRaw: async (_sql: TemplateStringsArray, _provider: string, value: number) => {
      seconds = Math.max(seconds, value);
    },
  } as unknown as PrismaClient;
  const limiter = { acquire: async () => undefined };

  return [
    new TmdbCooldownGate(database, limiter),
    new TmdbCooldownGate(database, limiter),
  ] as const;
}

describe('TMDB cooldown', () => {
  test('stops the requests of another instance and gives the remaining time', async () => {
    const [first, second] = setup();

    await expect(second.acquire()).resolves.toBeUndefined();
    await first.coolDown(17);
    await expect(second.acquire()).rejects.toMatchObject({
      code: ApiErrorCode.RateLimited,
      retryAfterSeconds: 17,
    });
  });

  test('limits an unreasonable delay and has a default delay', async () => {
    const [long] = setup();
    await long.coolDown(10_000_000);
    await expect(long.acquire()).rejects.toMatchObject({ retryAfterSeconds: 3600 });

    const [unknown] = setup();
    await unknown.coolDown(undefined);
    await expect(unknown.acquire()).rejects.toMatchObject({ retryAfterSeconds: 10 });
  });
});
