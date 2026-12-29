import { useEffect, useState } from 'react';
import type { CatalogRecord } from '@filecab/contracts';
import type { MarkDeviceData } from '../models/mark-page-model';
import { itemCatalogIds } from '../session/subject-key';
import type { MarkSessionRecord } from '../session';

/** Loads the snapshots of the titles and the franchise members of a session. */
export function useMarkTitles(record: MarkSessionRecord | null, data: MarkDeviceData) {
  const [titles, setTitles] = useState<Record<string, CatalogRecord>>({});

  useEffect(() => {
    if (!record) return;

    let active = true;
    const ids = record.items.flatMap((item) => [item.catalogId, ...itemCatalogIds(item)]);
    const load = () => {
      data
        .loadTitles([...new Set(ids)])
        .then((loaded) => {
          if (active) setTitles(loaded);
        })
        .catch(() => {});
    };
    load();
    window.addEventListener('online', load);

    return () => {
      active = false;
      window.removeEventListener('online', load);
    };
  }, [record?.key, record?.createdAt, data]);

  return titles;
}
