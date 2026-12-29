import {
  CATALOG_ITEMS_BATCH_MAX,
  type CatalogItemsBatch,
  type CatalogRecord,
} from '@filecab/contracts';

/**
 * Keeps the last loaded titles, so a resumed session shows them offline. The titles show what the
 * owner marked and the private lists, so the library deletion removes them.
 */
export const MARK_TITLES_KEY = 'filecab.markTitles';

/** The number of titles that the device keeps. */
const STORED_TITLES = 200;

/** Loads catalog titles by ID and keeps the loaded ones. */
export interface MarkCatalog {
  /** Returns the known titles of the IDs. A failed request leaves the unread IDs out. */
  load(catalogIds: string[]): Promise<Record<string, CatalogRecord>>;
}

/** Reads the stored titles. Missing or damaged data gives none. */
function storedTitles(): [string, CatalogRecord][] {
  try {
    const value: unknown = JSON.parse(globalThis.localStorage?.getItem(MARK_TITLES_KEY) ?? '[]');

    return Array.isArray(value) ? (value as [string, CatalogRecord][]) : [];
  } catch {
    return [];
  }
}

/** The number of titles that the page keeps in memory. */
const CACHED_TITLES = 1000;

/** The wait after a load before the device stores the titles, so close loads write once. */
const STORE_DELAY = 2000;

/** Creates the title cache over the `items/batch` request of the signed-in owner. */
export function createMarkCatalog(
  request: (catalogIds: string[]) => Promise<CatalogItemsBatch>,
): MarkCatalog {
  const titles = new Map(storedTitles());
  // The requests in flight by catalog ID, so that overlapping loads read each title once. Each
  // gives the records that it read, so a load does not depend on the capped cache.
  const pending = new Map<string, Promise<CatalogRecord[]>>();
  let storeTimer: ReturnType<typeof setTimeout> | undefined;

  /** Keeps a title as the newest one and drops the oldest titles over the memory cap. */
  const remember = (record: CatalogRecord) => {
    titles.delete(record.catalogId!);
    titles.set(record.catalogId!, record);

    for (const oldest of titles.keys()) {
      if (titles.size <= CACHED_TITLES) break;

      titles.delete(oldest);
    }
  };

  /** Stores the newest titles once the loads stop for a moment. */
  const scheduleStore = () => {
    clearTimeout(storeTimer);
    storeTimer = setTimeout(() => {
      try {
        globalThis.localStorage?.setItem(
          MARK_TITLES_KEY,
          JSON.stringify([...titles].slice(-STORED_TITLES)),
        );
      } catch {
        // A full or blocked storage keeps the titles only for this page.
      }
    }, STORE_DELAY);
  };

  /** Requests one batch. A failed request leaves its titles unread. */
  const requestBatch = async (catalogIds: string[]): Promise<CatalogRecord[]> => {
    try {
      const batch = await request(catalogIds);

      for (const record of batch.items) remember(record);

      scheduleStore();

      return batch.items;
    } catch {
      // The titles stay unread, so the next load asks for them again.
      return [];
    } finally {
      for (const catalogId of catalogIds) pending.delete(catalogId);
    }
  };

  return {
    async load(catalogIds) {
      const result: Record<string, CatalogRecord> = {};
      const missing = new Set<string>();

      for (const catalogId of catalogIds) {
        const record = titles.get(catalogId);

        if (record) result[catalogId] = record;
        else if (!pending.has(catalogId)) missing.add(catalogId);
      }

      const unread = [...missing];

      for (let start = 0; start < unread.length; start += CATALOG_ITEMS_BATCH_MAX) {
        const batch = unread.slice(start, start + CATALOG_ITEMS_BATCH_MAX);
        const read = requestBatch(batch);

        for (const catalogId of batch) pending.set(catalogId, read);
      }

      const reads = new Set(
        catalogIds.flatMap((catalogId) =>
          result[catalogId] ? [] : (pending.get(catalogId) ?? []),
        ),
      );
      const wanted = new Set(catalogIds);

      for (const records of await Promise.all(reads))
        for (const record of records)
          if (wanted.has(record.catalogId!)) result[record.catalogId!] = record;

      // The result keeps the order of the requested IDs.
      return Object.fromEntries(
        catalogIds.flatMap((catalogId) =>
          result[catalogId] ? [[catalogId, result[catalogId]]] : [],
        ),
      );
    },
  };
}
