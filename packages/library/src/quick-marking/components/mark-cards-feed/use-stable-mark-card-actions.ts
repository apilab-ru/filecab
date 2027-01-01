import { useLayoutEffect, useRef, useState } from 'react';
import type { MarkCardActions } from '../mark-card/model-mark-card';

/** Returns actions that keep their identity and call the latest ones, so a row can be memoized. */
export function useStableMarkCardActions(actions: MarkCardActions): MarkCardActions {
  const latest = useRef(actions);
  const [stable] = useState<MarkCardActions>(() => ({
    onSeen: (key) => latest.current.onSeen(key),
    onRate: (key) => latest.current.onRate(key),
    onWantToWatch: (key) => latest.current.onWantToWatch(key),
    onStatus: (key, status) => latest.current.onStatus(key, status),
    onNotSeen: (key) => latest.current.onNotSeen(key),
    onUnsure: (key) => latest.current.onUnsure(key),
    onClear: (key) => latest.current.onClear(key),
    onOpenDetails: (key) => latest.current.onOpenDetails(key),
    onOpenGroup: (key) => latest.current.onOpenGroup(key),
    onRetry: (key) => latest.current.onRetry(key),
  }));

  useLayoutEffect(() => {
    latest.current = actions;
  });

  return stable;
}
