/** Configures the daily quick marking queue build. Null disables polling. */
export interface MarkQueueOptions {
  pollMs: number | null;
}

/** Polls for queue build jobs every 5 seconds by default. */
export const DEFAULT_MARK_QUEUE_OPTIONS: MarkQueueOptions = { pollMs: 5000 };

/** Injection token of the queue build options. */
export const MARK_QUEUE_OPTIONS = Symbol('MARK_QUEUE_OPTIONS');
