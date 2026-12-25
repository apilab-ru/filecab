import { createStore } from 'zustand/vanilla';
import { PosterMode } from './models/poster';

/** One small TMDB image that shows whether the client can reach the TMDB image origin. */
export const POSTER_PROBE_URL = 'https://image.tmdb.org/t/p/w92/jUo8cNmU400WtZiJss45HNXlQ2e.jpg';

export const POSTER_PROBE_TIMEOUT_MS = 3000;

export const POSTER_MODE_KEY = 'filecab.posterMode';

/** Loads the probe image. Resolves false after a failure or a timeout. */
function loadProbeImage(): Promise<boolean> {
  return new Promise((resolve) => {
    const image = new Image();
    const finish = (loaded: boolean) => {
      clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      resolve(loaded);
    };
    const timer = setTimeout(() => finish(false), POSTER_PROBE_TIMEOUT_MS);
    image.onload = () => finish(true);
    image.onerror = () => finish(false);
    image.referrerPolicy = 'no-referrer';
    image.src = POSTER_PROBE_URL;
  });
}

/** Reads the mode of the last start. Blocked storage gives the global mode. */
function storedMode(): PosterMode {
  try {
    const stored = localStorage.getItem(POSTER_MODE_KEY);

    return stored === PosterMode.Russia ? PosterMode.Russia : PosterMode.Global;
  } catch {
    return PosterMode.Global;
  }
}

/** Keeps the mode for the next start, when storage is available. */
function storeMode(mode: PosterMode): void {
  try {
    localStorage.setItem(POSTER_MODE_KEY, mode);
  } catch {
    // The mode stays in memory for this session.
  }
}

/**
 * Keeps the poster mode of the session. `start` uses the last mode at once and probes one time.
 * The mode is null until `start`, so a render reads no browser storage.
 */
export function createPosterModeStore(probe: () => Promise<boolean> = loadProbeImage) {
  let started = false;

  return createStore<{ mode: PosterMode | null; start(): void }>((set) => ({
    mode: null,
    start() {
      if (started) return;

      started = true;
      set({ mode: storedMode() });
      void probe().then((loaded) => {
        const mode = loaded ? PosterMode.Global : PosterMode.Russia;
        storeMode(mode);
        set({ mode });
      });
    },
  }));
}

export const posterModeStore = createPosterModeStore();
