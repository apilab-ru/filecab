import { useContext, useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { WorkspaceContext } from '../models/workspace';
import type { PosterResolution, PosterSnapshot } from './models/poster';
import { posterModeStore } from './poster-mode-store';
import { posterResolveStore } from './poster-resolve-store';
import { posterSrc, selectPoster, storedPosterId } from './poster-selection';

/** Subscribes to the resolve request of one link only, when it is a stored file path. */
function useResolutions(link: string | null | undefined) {
  const id = link ? storedPosterId(link) : null;
  const resolution = useStore(posterResolveStore, (state) =>
    id ? state.resolutions[id] : undefined,
  );
  const resolutions: Record<string, PosterResolution> = {};

  if (id && resolution) resolutions[id] = resolution;

  return resolutions;
}

/**
 * Gives the poster image of a snapshot. `src` is null while the card shows the poster fallback.
 * Use `imageKey` as the key of the image, so that a resolved file loads again. Call `onError`
 * when the image fails.
 */
export function usePosterSource(snapshot: PosterSnapshot | undefined) {
  const origin = useContext(WorkspaceContext)?.origin ?? '';
  const mode = useStore(posterModeStore, (state) => state.mode);
  const resolutions = {
    ...useResolutions(snapshot?.posterUrl),
    ...useResolutions(snapshot?.posterUrlRu),
  };
  const [failures, setFailures] = useState<Readonly<Record<string, number>>>({});
  const { link, attempt } = selectPoster(snapshot, mode, resolutions, failures);
  useEffect(() => posterModeStore.getState().start(), []);
  const onError = () => {
    if (!link) return;

    setFailures((current) => ({ ...current, [link]: attempt + 1 }));
    const catalogId = storedPosterId(link);

    if (catalogId) posterResolveStore.getState().resolve(origin, catalogId);
  };
  const src = link ? posterSrc(origin, link) : null;

  return { src, imageKey: `${src}#${attempt}`, onError };
}
