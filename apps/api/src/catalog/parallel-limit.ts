/** Runs work when a slot is free, and returns its result. */
export type ParallelLimit = <Result>(work: () => Promise<Result>) => Promise<Result>;

/** Creates a limit of parallel work. Waiting work starts in its order. */
export function parallelLimit(max: number): ParallelLimit {
  const waiting: Array<() => void> = [];
  let active = 0;

  return async (work) => {
    if (active >= max) await new Promise<void>((resolve) => waiting.push(resolve));
    else active += 1;

    try {
      return await work();
    } finally {
      const next = waiting.shift();

      // The slot goes to the next work, so the number of active slots stays.
      if (next) next();
      else active -= 1;
    }
  };
}
