/** This many unexpected failures in a row end a job. */
const MAX_ATTEMPTS = 5;

/** The end of the job error while the job waits after an unexpected failure. */
const ATTEMPT = /, attempt (\d+) of \d+$/;

/** The wait after the first unexpected failure. It doubles with each attempt. */
const RETRY_WAIT_MS = 60 * 1000;

/** What a job does after an unexpected failure. */
export interface JobRetry {
  /** The new job error. */
  error: string;
  /** The wait before the next attempt, or null when the job fails. */
  delayMs: number | null;
}

/**
 * Selects the wait after an unexpected failure. The stored job error holds the number of the
 * attempt, and saved progress clears it, so the attempts count failures in a row.
 */
export function nextRetry(storedError: string | null, reason: string): JobRetry {
  const attempt = Number(ATTEMPT.exec(storedError ?? '')?.[1] ?? 0) + 1;

  if (attempt >= MAX_ATTEMPTS) return { error: reason, delayMs: null };

  return {
    error: `${reason}, attempt ${attempt} of ${MAX_ATTEMPTS}`,
    delayMs: RETRY_WAIT_MS * 2 ** (attempt - 1),
  };
}
