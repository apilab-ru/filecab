import type { CatalogItemsBatch, MarkSession } from '@filecab/contracts';
import type { MarkDeviceData } from '@filecab/library/quick-marking';
import {
  LocalMarkDecisionRepository,
  markDecisionKey,
  readCollection,
  type LocalLibraryRepository,
  type WebsiteLocalDatabase,
} from '@filecab/local-library';
import { libraryClosing, libraryLifecycle } from '../library-lifecycle';
import { createMarkCatalog } from './mark-catalog';
import { createMarkLibrary } from './mark-library';
import { markRequest } from './mark-request';
import { createMarkSessionStorage } from './mark-session-storage';

/** Connects the session engine of the signed-in owner to the server and the local collections. */
export function createMarkDevice(
  repository: LocalLibraryRepository,
  database: WebsiteLocalDatabase,
  ownerId: string,
): MarkDeviceData {
  // Each library deletion starts a new generation, so the titles of this owner never come back.
  const { generation } = libraryLifecycle();
  const catalog = createMarkCatalog(
    (catalogIds) =>
      markRequest<CatalogItemsBatch>(ownerId, '/catalog/items/batch', 'POST', { catalogIds }),
    () => !libraryClosing() && libraryLifecycle().generation === generation,
  );
  const decisions = new LocalMarkDecisionRepository(database);

  return {
    loadTitles: (catalogIds) => catalog.load(catalogIds),
    async listDecisions() {
      return (await decisions.list()).flatMap(({ subjectKind, subjectId, decision }) =>
        decision ? [{ subjectKind, subjectId, decision }] : [],
      );
    },
    watch(listener) {
      // The change streams report each write, also of other tabs, without a first full read.
      const entries = database.entries.$.subscribe(() => listener());
      const marks = database.markDecisions.$.subscribe(() => listener());

      return () => {
        entries.unsubscribe();
        marks.unsubscribe();
      };
    },
    ports: {
      server: {
        start: (request) =>
          markRequest<MarkSession>(ownerId, '/library/mark-sessions', 'POST', request),
      },
      library: createMarkLibrary(repository, () => readCollection(database.entries), catalog),
      decisions: {
        read: (key) => decisions.read(markDecisionKey(key)),
        async write(key, decision) {
          await decisions.write([{ ...key, decision }]);
        },
        discard: (key) => decisions.discard(markDecisionKey(key)),
      },
      catalog: {
        async facts(catalogIds) {
          const titles = await catalog.load(catalogIds);

          return Object.fromEntries(
            Object.entries(titles).map(([catalogId, { snapshot }]) => [
              catalogId,
              { format: snapshot.format, episodeCount: snapshot.episodeCount },
            ]),
          );
        },
      },
      storage: createMarkSessionStorage(database),
      now: () => Date.now(),
    },
  };
}
