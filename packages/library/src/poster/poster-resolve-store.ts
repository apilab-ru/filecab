import { createStore } from 'zustand/vanilla';
import { catalogPosterResolve } from '../domain/catalog-client';
import { PosterResolveStatus, type PosterResolution } from './models/poster';

/** The longest wait before the repeat, also when `Retry-After` is longer. */
export const MAX_RETRY_WAIT_MS = 3_600_000;

/**
 * Keeps one resolve request for each catalog item in the session. A resolved link is display
 * state only: it changes no entry and no sync data.
 */
export function createPosterResolveStore(send: typeof catalogPosterResolve = catalogPosterResolve) {
  return createStore<{
    resolutions: Readonly<Record<string, PosterResolution>>;
    resolve(origin: string, catalogId: string): void;
  }>((set, get) => {
    const update = (catalogId: string, resolution: PosterResolution) =>
      set(({ resolutions }) => ({ resolutions: { ...resolutions, [catalogId]: resolution } }));
    const request = async (origin: string, catalogId: string, repeat: boolean) => {
      try {
        const result = await send(origin, catalogId);

        if (result.status !== PosterResolveStatus.Pending) {
          update(catalogId, result);
        } else if (repeat) {
          update(catalogId, { status: PosterResolveStatus.Queued });
          setTimeout(
            () => void request(origin, catalogId, false),
            Math.min(result.retryAfterMs, MAX_RETRY_WAIT_MS),
          );
        } else {
          update(catalogId, { status: PosterResolveStatus.Failed });
        }
      } catch {
        update(catalogId, { status: PosterResolveStatus.Failed });
      }
    };

    return {
      resolutions: {},
      resolve(origin, catalogId) {
        if (get().resolutions[catalogId]) return;

        update(catalogId, { status: PosterResolveStatus.Pending });
        void request(origin, catalogId, true);
      },
    };
  });
}

export const posterResolveStore = createPosterResolveStore();
