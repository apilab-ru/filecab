import type { MarkSessionRecord } from './models/mark-session-state';
import { itemOutcome } from './item-outcome';

/**
 * Returns the keys of a bulk skip, in the frozen order: the unanswered items of the given keys.
 * It excludes failed saves, pending edits, external changes, resolved groups and Don't remember.
 */
export function skippableKeys(
  record: MarkSessionRecord,
  keys: string[],
  pendingKeys: ReadonlySet<string>,
): string[] {
  const wanted = new Set(keys);

  return record.items
    .filter((item) => wanted.has(item.key) && !pendingKeys.has(item.key))
    .filter((item) => {
      const outcome = itemOutcome(record, item);

      return !outcome.resolved && !outcome.failed && !outcome.external;
    })
    .map((item) => item.key);
}
