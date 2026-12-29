import { useEffect, useState } from 'react';
import type { MarkSessionRequest } from '@filecab/contracts';
import { MarkLoadState, type MarkDeviceData } from '../models/mark-page-model';
import { markSessionFilterKey, MarkSessionEngine } from '../session';

/** The wait that joins the changes of one write into one refresh. */
const REFRESH_DEBOUNCE_MS = 100;

/** The loading result of one filter combination. */
interface OpenedSession {
  key: string;
  load: MarkLoadState;
  engine: MarkSessionEngine | null;
}

/**
 * Opens or resumes the session of the filters and keeps it current. A change of the filters leaves
 * the earlier session paused in device storage. The session is refreshed after a resume, after a
 * change of the entries or the decisions, and when the page shows again. The actions are the
 * methods of the engine.
 */
export function useMarkSession(request: MarkSessionRequest, data: MarkDeviceData) {
  const key = markSessionFilterKey(request);
  const [attempt, setAttempt] = useState(0);
  const [opened, setOpened] = useState<OpenedSession>({
    key,
    load: MarkLoadState.Loading,
    engine: null,
  });
  const [, setRevision] = useState(0);
  // A result of earlier filters never shows for the current ones.
  const current = opened.key === key ? opened : null;
  const engine = current?.engine ?? null;

  useEffect(() => {
    let active = true;
    setOpened({ key, load: MarkLoadState.Loading, engine: null });
    MarkSessionEngine.open(request, data.ports)
      .then((next) => {
        if (active) setOpened({ key, load: MarkLoadState.Ready, engine: next });
      })
      .catch(() => {
        const load = navigator.onLine ? MarkLoadState.Failed : MarkLoadState.Offline;

        if (active) setOpened({ key, load, engine: null });
      });

    return () => {
      active = false;
    };
  }, [key, data, attempt]);

  useEffect(() => {
    if (!engine) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      // A failed read keeps the known state. The next change reads it again.
      timer = setTimeout(() => void engine.refresh().catch(() => {}), REFRESH_DEBOUNCE_MS);
    };
    const visible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    const unsubscribe = engine.subscribe(() => setRevision((value) => value + 1));
    const unwatch = data.watch(refresh);
    document.addEventListener('visibilitychange', visible);
    refresh();

    return () => {
      clearTimeout(timer);
      unsubscribe();
      unwatch();
      document.removeEventListener('visibilitychange', visible);
    };
  }, [engine, data]);

  return {
    load: current?.load ?? MarkLoadState.Loading,
    engine,
    record: engine?.snapshot ?? null,
    retry: () => setAttempt((value) => value + 1),
  };
}
