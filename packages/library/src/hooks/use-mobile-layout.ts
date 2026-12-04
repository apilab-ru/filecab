import { useSyncExternalStore } from 'react';
import { MOBILE_MEDIA_QUERY } from '../models/mobile-layout';

/** Subscribes to changes of the mobile media query. */
function subscribe(onChange: () => void): () => void {
  const query = matchMedia(MOBILE_MEDIA_QUERY);
  query.addEventListener('change', onChange);

  return () => query.removeEventListener('change', onChange);
}

/** Reads the mobile media query now. */
function snapshot(): boolean {
  return matchMedia(MOBILE_MEDIA_QUERY).matches;
}

/** Returns true while the window uses the mobile layout. */
export function useMobileLayout(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
