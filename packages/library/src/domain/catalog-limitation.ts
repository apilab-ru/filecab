/** The status messages that a catalog search limitation can show. */
export type LimitationMessageKey = 'catalogLimited' | 'catalogUpstreamUnavailable';

/** Maps each catalog search limitation to its status message. Other values have no message. */
const LIMITATION_MESSAGE_KEYS: Partial<Record<string, LimitationMessageKey>> = {
  'lookahead-exhausted': 'catalogLimited',
  'unsupported-filter': 'catalogLimited',
  'upstream-unavailable': 'catalogUpstreamUnavailable',
};

/** Returns the status message key of a search limitation, or null when it has no message. */
export function limitationMessageKey(limitation: string | undefined): LimitationMessageKey | null {
  if (!limitation) return null;

  return LIMITATION_MESSAGE_KEYS[limitation] ?? null;
}
