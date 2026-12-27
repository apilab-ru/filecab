import { sleep } from '../catalog/provider-pause';

/** Limits a list of requests. */
export interface PacedOptions {
  /** The number of starts each second, and of parallel requests. */
  perSecond: number;
  signal: AbortSignal;
  /** Checked before each start, when the items are records of a job. False stops new starts. */
  isActive?: () => Promise<boolean>;
}

/**
 * Starts the work of each item in order, evenly over time. Even starts keep the wait for a slot of
 * the shared rate limit short, so the job does not hold the database connections. The first error
 * or an abort stops new starts. The function waits for the started work, then returns the error.
 */
export async function runPaced<Item>(
  items: Item[],
  { perSecond, signal, isActive }: PacedOptions,
  work: (item: Item) => Promise<void>,
): Promise<{ error: unknown } | null> {
  const active = new Set<Promise<void>>();
  const interval = 1000 / perSecond;
  const failures: unknown[] = [];
  let next = Date.now();

  for (const item of items) {
    const wait = next - Date.now();

    if (wait > 0) await sleep(wait);

    if (active.size >= perSecond) await Promise.race(active);

    if (failures.length || signal.aborted) break;

    if (isActive && !(await isActive())) break;

    // A short delay of the process does not slow the pace, and a long one gives no burst.
    next = Math.max(next, Date.now() - interval) + interval;
    const run = work(item)
      .catch((error: unknown) => void failures.push(error))
      .finally(() => active.delete(run));
    active.add(run);
  }

  await Promise.all(active);

  return failures.length ? { error: failures[0] } : null;
}
