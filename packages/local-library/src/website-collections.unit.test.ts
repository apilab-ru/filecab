import {
  Category,
  MarkDecisionKind,
  MarkPeriodPreset,
  MarkSubjectKind,
  ReleaseState,
} from '@filecab/contracts';
import { createRxDatabase, type RxJsonSchema } from 'rxdb/plugins/core';
import { getRxStorageMemory } from 'rxdb/plugins/storage-memory';
import { describe, expect, it } from 'vitest';
import { addWebsiteCollections, createLocalDatabase, readCollection } from './database';
import markSessionSchema from './mark-session.schema.json';
import type { LocalMarkSession } from './models/local-mark-session';

const decision = {
  key: 'franchise:shikimori:naruto',
  subjectKind: MarkSubjectKind.Franchise,
  subjectId: 'shikimori:naruto',
  decision: MarkDecisionKind.Skipped,
  updatedAt: '2026-12-28T10:00:00.000Z',
  pending: true,
  sent: false,
  acknowledged: null,
  replacedSent: null,
};

const session = {
  key: 'anime|all||',
  category: Category.Anime,
  period: MarkPeriodPreset.All,
  genre: null,
  country: null,
  items: [
    {
      key: 'franchise:shikimori:naruto',
      subjectKind: MarkSubjectKind.Franchise,
      subjectId: 'shikimori:naruto',
      catalogId: '6f1b9c2e-3a4d-4e5f-8a9b-0c1d2e3f4a5b',
      members: [
        {
          catalogId: '6f1b9c2e-3a4d-4e5f-8a9b-0c1d2e3f4a5b',
          releaseState: ReleaseState.Complete,
          year: 2002,
          eligible: true,
        },
      ],
      releaseState: ReleaseState.Complete,
      year: 2002,
    },
  ],
  exhausted: false,
  processedKeys: [],
  undo: [{ kind: 'skip', keys: ['franchise:shikimori:naruto'] }],
  state: { batch: 0 },
  createdAt: 1,
  updatedAt: 2,
};

describe('website feature collections', () => {
  it('keeps a decision and an unfinished session when the website opens the database again', async () => {
    const name = 'website-collections-reopen';
    const first = await addWebsiteCollections(
      await createLocalDatabase(name, getRxStorageMemory()),
    );
    await first.markDecisions.insert(decision);
    await first.markSessions.insert(session);
    await first.close();

    const second = await addWebsiteCollections(
      await createLocalDatabase(name, getRxStorageMemory()),
    );
    await addWebsiteCollections(second);

    expect(await readCollection(second.markDecisions)).toEqual([decision]);
    expect(await readCollection(second.markSessions)).toEqual([session]);
    await second.close();
  });

  it('rejects a decision value that the schema does not permit', async () => {
    const database = await addWebsiteCollections(
      await createLocalDatabase('website-collections-invalid', getRxStorageMemory()),
    );

    await expect(
      database.markDecisions.insert({ ...decision, decision: 'seen' as MarkDecisionKind }),
    ).rejects.toThrow();
    await database.close();
  });

  it('reports unreadable session data again on each retry', async () => {
    const name = 'website-collections-corrupt';
    const raw = await createRxDatabase({ name, storage: getRxStorageMemory() });
    const { markSessions } = await raw.addCollections({
      markSessions: { schema: markSessionSchema as RxJsonSchema<LocalMarkSession> },
    });
    await markSessions.insert({ ...session, category: 'music' as Category });
    await raw.close();
    const database = await createLocalDatabase(name, getRxStorageMemory());

    await expect(addWebsiteCollections(database)).rejects.toThrow();
    await expect(addWebsiteCollections(database)).rejects.toThrow();
    await database.close();
  });

  it('leaves the feature collections out of a database that the extension opens', async () => {
    const database = await createLocalDatabase(
      'website-collections-extension',
      getRxStorageMemory(),
    );

    expect(Object.keys(database.collections)).not.toContain('markDecisions');
    expect(Object.keys(database.collections)).not.toContain('markSessions');
    await database.close();
  });
});
