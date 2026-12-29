import { useEffect, useState } from 'react';
import type { MarkDeviceData } from '@filecab/library/quick-marking';
import {
  closeLocalDatabase,
  openWebsiteLocalDatabase,
  type LocalLibraryRepository,
} from '@filecab/local-library';
import { createMarkDevice } from './mark-device';

/**
 * Supplies the marking data of the bound owner library. Without a repository or an owner, for
 * example for a guest, it opens nothing.
 */
export function useMarkDevice(repository: LocalLibraryRepository | null, ownerId: string | null) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    repository: LocalLibraryRepository | null;
    data: MarkDeviceData | null;
    failed: boolean;
  }>({ repository: null, data: null, failed: false });

  useEffect(() => {
    setState({ repository: null, data: null, failed: false });

    if (!repository || !ownerId) return;

    let active = true;
    const opened = openWebsiteLocalDatabase();
    opened
      .then((database) => {
        if (active)
          setState({
            repository,
            data: createMarkDevice(repository, database, ownerId),
            failed: false,
          });
      })
      .catch(() => {
        if (active) setState({ repository, data: null, failed: true });
      });

    return () => {
      active = false;
      // A failed open holds no connection.
      void opened.then(closeLocalDatabase, () => {});
    };
  }, [repository, ownerId, attempt]);

  const current = state.repository === repository ? state : null;

  return {
    data: current?.data ?? null,
    failed: current?.failed ?? false,
    retry: () => setAttempt((value) => value + 1),
  };
}
