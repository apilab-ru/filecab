import {
  Category,
  Format,
  type MarkDecisionKey,
  MarkDecisionKind,
  type MarkSession,
  type MarkSessionItem,
  type MarkSessionRequest,
  MarkPeriodPreset,
  MarkSubjectKind,
  ReleaseState,
  Status,
} from '@filecab/contracts';
import { describe, expect, test } from 'vitest';
import {
  MarkActionStatus,
  type MarkDecisionPort,
  type MarkEntryValues,
  type MarkLibraryEntry,
  type MarkLibraryPort,
  type MarkSessionPorts,
  type MarkSessionRecord,
  type MarkSessionStoragePort,
  type MarkStoredDecision,
  type MarkTitleFacts,
  MarkSessionEngine,
} from './index';
import { latestSkip } from '../domain/session-views';

/** Keeps library entries in memory. `push` acts as the replication of the queued writes. */
class FakeLibrary implements MarkLibraryPort {
  readonly rows = new Map<string, MarkLibraryEntry & { catalogId: string; deleted: boolean }>();
  readonly calls: string[] = [];
  fail = false;
  /** Fails the create of this title only. */
  failOn: string | null = null;
  private next = 0;

  async read(catalogId: string) {
    const row = this.active(catalogId);

    return row ? { ...row } : null;
  }

  async create(catalogId: string, _category: Category, values: MarkEntryValues) {
    if (this.fail || this.failOn === catalogId) throw new Error('offline');

    this.next += 1;

    const row = {
      entryId: `e${this.next}`,
      catalogId,
      ...values,
      annotated: false,
      sent: false,
      deleted: false,
    };

    this.rows.set(row.entryId, row);
    this.calls.push(`create ${catalogId}`);

    return { ...row };
  }

  async update(entryId: string, values: MarkEntryValues) {
    if (this.fail) throw new Error('offline');

    const row = this.rows.get(entryId)!;

    Object.assign(row, values);
    this.calls.push(`update ${row.catalogId}`);

    return { ...row };
  }

  async discard(entryId: string) {
    const row = this.rows.get(entryId)!;

    if (row.sent) return false;

    this.calls.push(`discard ${row.catalogId}`);
    this.rows.delete(entryId);

    return true;
  }

  async delete(entryId: string) {
    const row = this.rows.get(entryId)!;

    row.deleted = true;
    this.calls.push(`delete ${row.catalogId}`);
  }

  push() {
    for (const row of this.rows.values()) row.sent = true;
  }

  /** Writes a change of another device that replication brings in. */
  external(catalogId: string, values: Partial<MarkLibraryEntry> = {}) {
    const row = this.active(catalogId);

    if (row) Object.assign(row, values);
    else
      this.rows.set(`x-${catalogId}`, {
        entryId: `x-${catalogId}`,
        catalogId,
        status: null,
        progress: 0,
        rating: 0,
        annotated: false,
        sent: true,
        deleted: false,
        ...values,
      });
  }

  /** Deletes an entry on another device. */
  externalDelete(catalogId: string) {
    this.active(catalogId)!.deleted = true;
  }

  active(catalogId: string) {
    return [...this.rows.values()].find((r) => r.catalogId === catalogId && !r.deleted);
  }
}

/** Keeps private decisions in memory. */
class FakeDecisions implements MarkDecisionPort {
  readonly rows = new Map<string, MarkStoredDecision>();
  /** The values that the server acknowledged, by key. */
  private readonly acknowledged = new Map<string, MarkStoredDecision>();
  readonly calls: string[] = [];
  /** A request carries each write right after the read, so a discard comes too late. */
  carried = false;

  async read(key: MarkDecisionKey) {
    return this.rows.get(text(key)) ?? { decision: null, sent: true };
  }

  async write(key: MarkDecisionKey, decision: MarkDecisionKind | null) {
    const current = this.rows.get(text(key));

    if (current?.sent && !this.acknowledged.has(text(key)))
      this.acknowledged.set(text(key), current);

    this.rows.set(text(key), { decision, sent: false });
    this.calls.push(`write ${text(key)} ${decision}`);
  }

  async discard(key: MarkDecisionKey) {
    if (this.carried) return false;

    const acknowledged = this.acknowledged.get(text(key));

    if (acknowledged) this.rows.set(text(key), acknowledged);
    else this.rows.delete(text(key));

    this.acknowledged.delete(text(key));
    this.calls.push(`discard ${text(key)}`);

    return true;
  }

  push() {
    for (const row of this.rows.values()) row.sent = true;

    this.acknowledged.clear();
  }

  decision(key: string) {
    return this.rows.get(key)?.decision ?? null;
  }
}

/** Keeps the stored sessions in memory, as the local `markSessions` collection does. */
class FakeStorage implements MarkSessionStoragePort {
  readonly rows = new Map<string, string>();
  private lock: Promise<unknown> = Promise.resolve();

  exclusive<T>(_key: string, task: () => Promise<T>): Promise<T> {
    const next = this.lock.then(task, task);

    this.lock = next.catch(() => undefined);

    return next;
  }

  async load(key: string) {
    const row = this.rows.get(key);

    return row ? (JSON.parse(row) as MarkSessionRecord) : null;
  }

  async save(record: MarkSessionRecord) {
    this.rows.set(record.key, JSON.stringify(record));
  }

  async remove(key: string) {
    this.rows.delete(key);
  }
}

/** Returns the decision key text. */
function text(key: MarkDecisionKey) {
  return `${key.subjectKind}:${key.subjectId}`;
}

/** Returns a standalone title item. */
function title(catalogId: string, releaseState: ReleaseState | null = null): MarkSessionItem {
  return {
    key: `title:${catalogId}`,
    subjectKind: MarkSubjectKind.Title,
    subjectId: catalogId,
    catalogId,
    members: [],
    releaseState,
    year: 1999,
  };
}

/** Returns film items c1 to cN. */
function films(count: number): MarkSessionItem[] {
  return Array.from({ length: count }, (_, index) => title(`c${index + 1}`));
}

const NARUTO: MarkSessionItem = {
  key: 'franchise:shikimori:naruto',
  subjectKind: MarkSubjectKind.Franchise,
  subjectId: 'shikimori:naruto',
  catalogId: 'naruto',
  releaseState: ReleaseState.Complete,
  year: 2002,
  members: [
    { catalogId: 'naruto', releaseState: ReleaseState.Complete, year: 2002, eligible: true },
    { catalogId: 'shippuden', releaseState: ReleaseState.Airing, year: 2007, eligible: true },
    { catalogId: 'snow', releaseState: ReleaseState.Complete, year: 2004, eligible: true },
    { catalogId: 'rock-lee', releaseState: ReleaseState.Complete, year: 2012, eligible: true },
    { catalogId: 'crossroads', releaseState: ReleaseState.Complete, year: 2009, eligible: true },
    { catalogId: 'next', releaseState: ReleaseState.Announced, year: null, eligible: false },
  ],
};

const FACTS: Record<string, MarkTitleFacts> = {
  naruto: { format: Format.Tv, episodeCount: 220 },
  shippuden: { format: Format.Tv, episodeCount: null },
  snow: { format: Format.Movie, episodeCount: 1 },
  'rock-lee': { format: Format.Tv, episodeCount: 51 },
  crossroads: { format: Format.Special, episodeCount: 1 },
  next: { format: Format.Tv, episodeCount: null },
};

const FILMS: MarkSessionRequest = {
  category: Category.Films,
  period: MarkPeriodPreset.All,
  genre: null,
  country: null,
};

/** Builds ports with the given server sessions, one per start request in order. */
function setup(...sessions: MarkSessionItem[][]) {
  const library = new FakeLibrary();
  const decisions = new FakeDecisions();
  const storage = new FakeStorage();
  const starts: MarkSessionRequest[] = [];
  const ports: MarkSessionPorts = {
    server: {
      async start(request): Promise<MarkSession> {
        starts.push(request);

        return { schemaVersion: 1, items: sessions[starts.length - 1] ?? [], exhausted: false };
      },
    },
    library,
    decisions,
    catalog: {
      async facts(ids) {
        return Object.fromEntries(
          ids.flatMap((id) => {
            const facts = FACTS[id];

            return facts ? [[id, facts] as const] : [];
          }),
        );
      },
    },
    storage,
    now: () => 1_000,
  };

  return { ports, library, decisions, storage, starts };
}

/** Returns the target of a title. */
function at(catalogId: string) {
  return { key: `title:${catalogId}` };
}

describe('pages, skips and Undo', () => {
  test('Next skips only the unanswered item, and two Undos return the page with its marks', async () => {
    const { ports, decisions } = setup(films(8));
    const engine = await MarkSessionEngine.open(FILMS, ports);

    await engine.markSeen(at('c1'));
    await engine.markSeen(at('c2'));
    await engine.decide(at('c3'), MarkDecisionKind.Unsure);

    const page = ['title:c1', 'title:c2', 'title:c3', 'title:c4'];

    expect(engine.skippableKeys(page)).toEqual(['title:c4']);

    const skip = await engine.skip(page);

    expect(skip.count).toBe(1);
    expect(decisions.decision('title:c4')).toBe(MarkDecisionKind.Skipped);

    await engine.markSeen(at('c5'));

    expect((await engine.undo()).revisitKey).toBe('title:c5');
    expect((await engine.undo()).revisitKey).toBe('title:c4');
    expect(engine.snapshot.processedKeys).toEqual(['title:c1', 'title:c2', 'title:c3']);
    expect(engine.outcome('title:c3')?.decision).toBe(MarkDecisionKind.Unsure);
    expect(decisions.decision('title:c4')).toBeNull();
    expect(engine.firstUnansweredKey()).toBe('title:c4');
  });

  test('a reload and a filter change resume the session without a skip', async () => {
    const { ports, starts, decisions } = setup(films(6), [title('t1')]);
    const first = await MarkSessionEngine.open(FILMS, ports);

    await first.markSeen(at('c1'));
    await first.markSeen(at('c3'));

    const other = await MarkSessionEngine.open({ ...FILMS, period: '1990s' }, ports);

    expect(other.snapshot.items.map((item) => item.key)).toEqual(['title:t1']);

    const resumed = await MarkSessionEngine.open(FILMS, ports);

    expect(starts).toHaveLength(2);
    expect(resumed.snapshot.items.map((item) => item.key)).toEqual(
      first.snapshot.items.map((item) => item.key),
    );
    expect(resumed.snapshot.processedKeys).toEqual(['title:c1', 'title:c3']);
    expect(resumed.firstUnansweredKey()).toBe('title:c2');
    expect(decisions.rows.size).toBe(0);
    expect((await resumed.undo()).revisitKey).toBe('title:c3');
  });

  test('the review offers the last 2 of 40, Undo returns them, and the finish keeps the outcomes', async () => {
    const { ports, storage, library, decisions } = setup(films(40));
    const engine = await MarkSessionEngine.open(FILMS, ports);
    const keys = engine.snapshot.items.map((item) => item.key);

    for (let index = 1; index <= 18; index += 1) await engine.markSeen(at(`c${index}`));

    for (let index = 19; index <= 23; index += 1)
      await engine.setStatus(at(`c${index}`), Status.Planned);

    for (let index = 24; index <= 35; index += 1)
      await engine.decide(at(`c${index}`), MarkDecisionKind.Skipped);

    for (let index = 36; index <= 38; index += 1)
      await engine.decide(at(`c${index}`), MarkDecisionKind.Unsure);

    expect(engine.skippableKeys(keys)).toEqual(['title:c39', 'title:c40']);
    expect(engine.firstUnansweredKey()).toBe('title:c39');
    expect(engine.progress()).toEqual({ answered: 38, total: 40, added: 23 });

    await engine.skip(keys);

    expect(engine.progress()).toEqual({ answered: 40, total: 40, added: 23 });

    await engine.undo();

    expect(engine.progress().answered).toBe(38);

    const done = await engine.finalize();

    expect(done.finished).toBe(true);
    expect(storage.rows.size).toBe(0);
    expect([...library.rows.values()].filter((row) => !row.deleted)).toHaveLength(23);
    expect([...decisions.rows.values()].filter((row) => row.decision)).toHaveLength(15);
    expect((await engine.undo()).undone).toBe(false);
  });

  test('Undo of an unsent write removes it locally and Undo of a sent write sends a compensating write', async () => {
    const { ports, library, decisions } = setup(films(4));
    const engine = await MarkSessionEngine.open(FILMS, ports);

    await engine.markSeen(at('c1'));
    await engine.decide(at('c2'), MarkDecisionKind.Skipped);
    library.push();
    decisions.push();
    await engine.markSeen(at('c3'));
    await engine.decide(at('c4'), MarkDecisionKind.Unsure);

    for (let count = 0; count < 4; count += 1) await engine.undo();

    expect(library.calls.slice(-2)).toEqual(['discard c3', 'delete c1']);
    expect(library.rows.get('e1')?.deleted).toBe(true);
    expect(decisions.calls.slice(-2)).toEqual(['discard title:c4', 'write title:c2 null']);
    expect(engine.progress().answered).toBe(0);
  });

  test('a score right after Seen is undone with the mark in one step', async () => {
    const { ports, library } = setup(films(2));
    const engine = await MarkSessionEngine.open(FILMS, ports);

    await engine.markSeen(at('c1'));
    await engine.rate(at('c1'), 8);

    expect(library.active('c1')).toMatchObject({ status: Status.Complete, rating: 8 });

    await engine.undo();

    expect(library.active('c1')).toBeUndefined();
    expect(engine.canUndo()).toBe(false);
  });
});

describe('changes from elsewhere', () => {
  test('a newer edit survives Undo, and the next Undo still works', async () => {
    const { ports, library } = setup(films(3));
    const engine = await MarkSessionEngine.open(FILMS, ports);

    await engine.markSeen(at('c1'));
    await engine.markSeen(at('c2'));
    library.push();
    library.external('c2', { rating: 9 });

    const undo = await engine.undo();

    expect(undo.conflicts).toEqual([{ itemKey: 'title:c2', subjectKey: 'title:c2' }]);
    expect(library.active('c2')).toMatchObject({ rating: 9 });
    expect(engine.outcome('title:c2')).toMatchObject({ resolved: true, external: true });

    await engine.undo();

    expect(library.active('c1')).toBeUndefined();
  });

  test('an item resolved elsewhere is not overwritten and leaves the bulk skip', async () => {
    const { ports, library, decisions } = setup(films(3));
    const engine = await MarkSessionEngine.open(FILMS, ports);

    library.external('c1', { status: Status.Planned });

    const mark = await engine.markSeen(at('c1'));

    expect(mark.status).toBe(MarkActionStatus.Conflict);
    expect(library.active('c1')).toMatchObject({ status: Status.Planned });
    expect(engine.outcome('title:c1')).toMatchObject({ resolved: true, external: true });
    expect(engine.skippableKeys(['title:c1', 'title:c2'])).toEqual(['title:c2']);
    expect((await engine.decide(at('c1'), MarkDecisionKind.Skipped)).status).toBe(
      MarkActionStatus.Protected,
    );
    expect(decisions.rows.size).toBe(0);
  });
});

describe('franchises', () => {
  const ANIME: MarkSessionRequest = { ...FILMS, category: Category.Anime, country: 'JP' };

  test('two selected members give two entries without scores and resolve the group once', async () => {
    const { ports, library, decisions, starts } = setup([NARUTO, title('aot')]);
    const engine = await MarkSessionEngine.open(ANIME, ports);

    await engine.markSeen({ key: NARUTO.key, catalogId: 'naruto' });
    await engine.markSeen({ key: NARUTO.key, catalogId: 'shippuden' });

    expect(starts[0]?.country).toBeNull();
    expect(library.active('naruto')).toMatchObject({
      status: Status.Complete,
      progress: 220,
      rating: 0,
    });
    expect(library.active('shippuden')).toMatchObject({ status: Status.Process, progress: null });
    expect(engine.progress()).toEqual({ answered: 1, total: 2, added: 2 });
    expect(decisions.decision(`franchise:${NARUTO.subjectId}`)).toBeNull();
    expect(engine.skippableKeys([NARUTO.key, 'title:aot'])).toEqual(['title:aot']);
  });

  test('Seen all series takes only released series without own decisions, in one Undo step', async () => {
    const { ports, library, decisions } = setup([NARUTO]);

    decisions.rows.set('title:rock-lee', { decision: MarkDecisionKind.Skipped, sent: true });

    const engine = await MarkSessionEngine.open(ANIME, ports);

    expect(engine.snapshot.state.externalKeys).toEqual([]);

    await engine.seenAllSeries(NARUTO.key);

    expect(library.calls).toEqual(['create naruto', 'create shippuden']);

    await engine.undo();

    expect(library.active('naruto')).toBeUndefined();
    expect(library.active('shippuden')).toBeUndefined();
  });

  test('Not seen any series marks only unanswered released series and Undo restores them', async () => {
    const { ports, decisions, library } = setup([NARUTO]);

    decisions.rows.set('title:rock-lee', { decision: MarkDecisionKind.Unsure, sent: true });

    const engine = await MarkSessionEngine.open(ANIME, ports);

    expect((await engine.notSeenAllSeries(NARUTO.key)).status).toBe(MarkActionStatus.Applied);
    expect(decisions.calls).toEqual([
      'write title:naruto skipped',
      'write title:shippuden skipped',
    ]);
    expect(library.calls).toEqual([]);
    expect(engine.outcome(NARUTO.key)?.decision).toBeNull();

    await engine.undo();

    expect(decisions.decision('title:naruto')).toBeNull();
    expect(decisions.decision('title:shippuden')).toBeNull();
    expect(decisions.decision('title:rock-lee')).toBe(MarkDecisionKind.Unsure);
  });

  test('a group skip stores only the group decision, and an uncheck restores a member decision', async () => {
    const { ports, library, decisions } = setup([NARUTO]);

    decisions.rows.set('title:rock-lee', { decision: MarkDecisionKind.Unsure, sent: true });

    const engine = await MarkSessionEngine.open(ANIME, ports);

    await engine.markSeen({ key: NARUTO.key, catalogId: 'rock-lee' });

    expect(decisions.decision('title:rock-lee')).toBeNull();

    await engine.clear({ key: NARUTO.key, catalogId: 'rock-lee' });

    expect(library.active('rock-lee')).toBeUndefined();
    expect(decisions.decision('title:rock-lee')).toBe(MarkDecisionKind.Unsure);
    expect(engine.outcome(NARUTO.key)?.resolved).toBe(false);

    await engine.decide({ key: NARUTO.key }, MarkDecisionKind.Skipped);

    expect(decisions.decision(`franchise:${NARUTO.subjectId}`)).toBe(MarkDecisionKind.Skipped);
    expect(decisions.decision('title:rock-lee')).toBe(MarkDecisionKind.Unsure);
    expect(decisions.decision('title:naruto')).toBeNull();
  });
});

describe('titles that the library already has', () => {
  test('a new session leaves them out and asks for the next one when none is left', async () => {
    const { ports, library, starts } = setup(films(2), [title('c8'), title('c9')]);

    library.external('c1', { status: Status.Planned });
    library.external('c2', { status: null });
    library.external('c8', { status: Status.Drop });

    const engine = await MarkSessionEngine.open(FILMS, ports);

    expect(starts).toHaveLength(2);
    expect(engine.snapshot.items.map((item) => item.key)).toEqual(['title:c9']);
  });

  test('a resumed session leaves out the titles that came into the library meanwhile', async () => {
    const { ports, library, starts } = setup(films(4));
    const engine = await MarkSessionEngine.open(FILMS, ports);

    await engine.markSeen(at('c1'));
    await engine.skip(['title:c2', 'title:c3']);
    library.external('c2', { status: Status.Planned });
    library.external('c4', { status: Status.Complete });

    const resumed = await MarkSessionEngine.open(FILMS, ports);

    // The title that this session added stays, with its mark.
    expect(resumed.snapshot.items.map((item) => item.key)).toEqual(['title:c1', 'title:c3']);
    expect(resumed.progress()).toMatchObject({ answered: 2, total: 2, added: 1 });
    expect(starts).toHaveLength(1);
    expect((await resumed.undo()).revisitKey).toBe('title:c3');
  });

  test('a franchise goes when the library has a member, but not for a member added here', async () => {
    const request: MarkSessionRequest = { ...FILMS, category: Category.Anime };
    const { ports, library } = setup([NARUTO, title('aot')]);
    const engine = await MarkSessionEngine.open(request, ports);

    await engine.markSeen({ key: NARUTO.key, catalogId: 'naruto' });
    library.external('snow', { status: Status.Planned });

    const resumed = await MarkSessionEngine.open(request, ports);

    expect(resumed.snapshot.items).toHaveLength(2);

    const other = setup([NARUTO, title('aot')]);

    other.library.external('snow', { status: Status.Planned });

    const fresh = await MarkSessionEngine.open(request, other.ports);

    expect(fresh.snapshot.items.map((item) => item.key)).toEqual(['title:aot']);
  });

  test('the start fails, and does not report the end, when the library has all read titles', async () => {
    const sessions = Array.from({ length: 9 }, (_, index) => [title(`o${index}`)]);
    const { ports, library } = setup(...sessions);

    for (const [item] of sessions) library.external(item!.catalogId, { status: Status.Planned });

    await expect(MarkSessionEngine.open(FILMS, ports)).rejects.toThrow();
  });

  test('the session after a finished one leaves out the titles that were just skipped', async () => {
    const { ports, starts } = setup(films(2), [title('c2'), title('c3')]);
    const engine = await MarkSessionEngine.open(FILMS, ports);

    await engine.markSeen(at('c1'));
    await engine.skip(['title:c2']);
    await engine.finalize();

    const next = await MarkSessionEngine.open(FILMS, ports);

    expect(starts).toHaveLength(2);
    expect(next.snapshot.items.map((item) => item.key)).toEqual(['title:c3']);
    expect(next.progress()).toEqual({ answered: 0, total: 1, added: 0 });
  });

  test('a resumed session with no title left starts a new one', async () => {
    const { ports, library, starts } = setup(films(1), [title('c9')]);

    await MarkSessionEngine.open(FILMS, ports);
    library.external('c1', { status: Status.Planned });

    const next = await MarkSessionEngine.open(FILMS, ports);

    expect(starts).toHaveLength(2);
    expect(next.snapshot.items.map((item) => item.key)).toEqual(['title:c9']);
  });
});

describe('failures and finalize', () => {
  test('a failed write leaves the item unanswered and blocks the finish until the owner leaves it', async () => {
    const { ports, library, storage } = setup(films(2));
    const engine = await MarkSessionEngine.open(FILMS, ports);

    library.fail = true;

    expect((await engine.markSeen(at('c1'))).status).toBe(MarkActionStatus.Failed);
    expect(engine.outcome('title:c1')).toMatchObject({ resolved: false, failed: true });
    expect(engine.skippableKeys(['title:c1', 'title:c2'])).toEqual(['title:c2']);
    expect((await engine.finalize()).finished).toBe(false);
    expect(storage.rows.size).toBe(1);

    library.fail = false;
    await engine.markSeen(at('c1'));

    expect(engine.outcome('title:c1')).toMatchObject({ resolved: true, failed: false });

    library.fail = true;
    await engine.markSeen(at('c2'));

    expect((await engine.finalize({ leaveFailed: true })).finished).toBe(true);
    expect(storage.rows.size).toBe(0);
  });
});

describe('review fixes', () => {
  const ANIME: MarkSessionRequest = { ...FILMS, category: Category.Anime };

  test('a discard that comes after a request carried the write falls back to a compensating write', async () => {
    const { ports, decisions } = setup(films(2));
    const engine = await MarkSessionEngine.open(FILMS, ports);

    await engine.decide(at('c1'), MarkDecisionKind.Skipped);
    decisions.carried = true;

    const undo = await engine.undo();

    expect(undo.undone).toBe(true);
    expect(decisions.calls.at(-1)).toBe('write title:c1 null');
    expect(decisions.decision('title:c1')).toBeNull();
  });

  test('an entry that another tab added again is protected from Not seen', async () => {
    const { ports, library, decisions } = setup(films(2));
    const engine = await MarkSessionEngine.open(FILMS, ports);

    await engine.markSeen(at('c1'));
    library.push();
    library.externalDelete('c1');
    library.external('c1', { status: Status.Complete });

    expect((await engine.decide(at('c1'), MarkDecisionKind.Skipped)).status).toBe(
      MarkActionStatus.Conflict,
    );
    expect((await engine.decide(at('c1'), MarkDecisionKind.Skipped)).status).toBe(
      MarkActionStatus.Protected,
    );
    expect(library.active('c1')?.entryId).toBe('x-c1');
    expect(decisions.rows.size).toBe(0);
  });

  test('Undo of Seen keeps an entry whose notes another tab edited', async () => {
    const { ports, library } = setup(films(2));
    const engine = await MarkSessionEngine.open(FILMS, ports);

    await engine.markSeen(at('c1'));
    library.external('c1', { annotated: true });
    await engine.refresh();

    const undo = await engine.undo();

    expect(undo.conflicts).toEqual([{ itemKey: 'title:c1', subjectKey: 'title:c1' }]);
    expect(library.active('c1')).toBeDefined();
  });

  test.each([{ annotated: true }, { rating: 9 }, { status: Status.Drop }])(
    'a clear and Not seen keep an entry that another device edited: %o',
    async (edit) => {
      const { ports, library, decisions } = setup(films(2));
      const engine = await MarkSessionEngine.open(FILMS, ports);

      await engine.markSeen(at('c1'));
      library.push();
      library.external('c1', edit);
      // The refresh after the synchronization takes the edit into the known state.
      await engine.refresh();

      expect((await engine.clear(at('c1'))).status).toBe(MarkActionStatus.Conflict);
      expect((await engine.decide(at('c1'), MarkDecisionKind.Skipped)).status).toBe(
        MarkActionStatus.Conflict,
      );
      expect(library.active('c1')).toMatchObject(edit);
      expect(decisions.rows.size).toBe(0);
    },
  );

  test('Not seen keeps a score from elsewhere, also after a later status change here', async () => {
    const { ports, library } = setup(films(2));
    const engine = await MarkSessionEngine.open(FILMS, ports);

    await engine.markSeen(at('c1'));
    library.push();
    library.external('c1', { rating: 9 });
    await engine.refresh();
    await engine.setStatus(at('c1'), Status.Drop);

    expect((await engine.decide(at('c1'), MarkDecisionKind.Skipped)).status).toBe(
      MarkActionStatus.Conflict,
    );
    expect(library.active('c1')).toMatchObject({ status: Status.Drop, rating: 9 });
  });

  test('Undo that keeps an entry does not return the private decision before it', async () => {
    const { ports, library, decisions } = setup(films(2));
    const engine = await MarkSessionEngine.open(FILMS, ports);

    await engine.decide(at('c1'), MarkDecisionKind.Skipped);
    await engine.markSeen(at('c1'));
    library.external('c1', { annotated: true });

    expect((await engine.undo()).conflicts).toHaveLength(1);
    expect(library.active('c1')).toBeDefined();
    expect(decisions.decision('title:c1')).toBeNull();
  });

  test('Undo of a score keeps a status that came from elsewhere before it', async () => {
    const { ports, library } = setup(films(2));
    const engine = await MarkSessionEngine.open(FILMS, ports);

    await engine.markSeen(at('c1'));
    library.external('c1', { status: Status.Drop });
    await engine.refresh();
    await engine.rate(at('c1'), 7);
    await engine.undo();

    expect(library.active('c1')).toMatchObject({ status: Status.Drop, rating: 0 });
  });

  test('a clear keeps an entry that another device deleted and added again', async () => {
    const { ports, library } = setup(films(2));
    const engine = await MarkSessionEngine.open(FILMS, ports);

    await engine.markSeen(at('c1'));
    library.push();
    library.externalDelete('c1');
    library.external('c1', { status: Status.Complete });
    await engine.refresh();

    expect((await engine.clear(at('c1'))).status).toBe(MarkActionStatus.Protected);
    expect(library.active('c1')?.entryId).toBe('x-c1');
  });

  test('a clear after a status change and its Undo removes the entry of this session', async () => {
    const { ports, library } = setup(films(2));
    const engine = await MarkSessionEngine.open(FILMS, ports);

    await engine.markSeen(at('c1'));
    await engine.setStatus(at('c1'), Status.Drop);
    library.push();
    expect(library.active('c1')).toMatchObject({ status: Status.Drop });
    await engine.undo();

    expect((await engine.clear(at('c1'))).status).toBe(MarkActionStatus.Applied);
    expect(library.active('c1')).toBeUndefined();
  });

  test('only the latest action counts as the skip that Undo reverses', async () => {
    const { ports } = setup(films(4));
    const engine = await MarkSessionEngine.open(FILMS, ports);

    await engine.skip(['title:c1', 'title:c2']);
    expect(latestSkip(engine.snapshot)).toEqual({ firstKey: 'title:c1', count: 2 });

    await engine.markSeen(at('c3'));
    expect(latestSkip(engine.snapshot)).toBeNull();

    // The Undo of the skip message does not reverse a newer mark.
    expect((await engine.undo('title:c1')).undone).toBe(false);
    expect(engine.outcome('title:c3')).toMatchObject({ resolved: true });

    await engine.undo();
    expect((await engine.undo('title:c1')).undone).toBe(true);
    expect(engine.outcome('title:c1')).toMatchObject({ resolved: false });
  });

  test('two tabs of one session keep the actions of each other', async () => {
    const { ports, library, starts } = setup(films(4));
    const first = await MarkSessionEngine.open(FILMS, ports);
    const second = await MarkSessionEngine.open(FILMS, ports);

    await first.markSeen(at('c1'));
    await second.markSeen(at('c2'));
    await first.markSeen(at('c3'));

    expect(starts).toHaveLength(1);
    expect(second.snapshot.processedKeys).toEqual(['title:c1', 'title:c2']);

    expect((await second.undo()).revisitKey).toBe('title:c3');
    expect((await first.undo()).revisitKey).toBe('title:c2');
    expect(first.snapshot.processedKeys).toEqual(['title:c1']);
    expect(library.active('c1')).toBeDefined();
  });

  test('a partly failed Seen all series leaves the group unanswered', async () => {
    const { ports, library } = setup([NARUTO]);
    const engine = await MarkSessionEngine.open(ANIME, ports);

    library.failOn = 'shippuden';

    expect((await engine.seenAllSeries(NARUTO.key)).status).toBe(MarkActionStatus.Failed);
    expect(library.active('naruto')).toBeDefined();
    expect(engine.outcome(NARUTO.key)).toMatchObject({ resolved: false, failed: true });
    expect(engine.progress().answered).toBe(0);
  });

  test('a member entry without a status handles the group', async () => {
    const { ports, library } = setup([NARUTO]);
    const engine = await MarkSessionEngine.open(ANIME, ports);

    library.external('snow', { status: null });
    await engine.refresh();

    expect(engine.outcome(NARUTO.key)?.resolved).toBe(true);
    expect(engine.skippableKeys([NARUTO.key])).toEqual([]);
  });

  test('Want to watch on a group skips a series with its own skip decision', async () => {
    const { ports, library, decisions } = setup([NARUTO]);

    decisions.rows.set('title:naruto', { decision: MarkDecisionKind.Skipped, sent: true });

    const engine = await MarkSessionEngine.open(ANIME, ports);

    await engine.wantToWatch({ key: NARUTO.key });

    expect(library.active('naruto')).toBeUndefined();
    expect(library.active('shippuden')).toMatchObject({ status: Status.Planned });
  });

  test('Restore clears decisions made outside the session, and Undo returns them', async () => {
    const { ports, decisions } = setup([NARUTO, title('aot')]);

    decisions.rows.set('title:rock-lee', { decision: MarkDecisionKind.Skipped, sent: true });

    const engine = await MarkSessionEngine.open(ANIME, ports);

    decisions.rows.set('title:aot', { decision: MarkDecisionKind.Unsure, sent: true });
    await engine.refresh();

    await engine.restore({ key: NARUTO.key, catalogId: 'rock-lee' });
    await engine.restore({ key: 'title:aot' });

    expect(decisions.decision('title:rock-lee')).toBeNull();
    expect(decisions.decision('title:aot')).toBeNull();
    expect(engine.firstUnansweredKey()).toBe(NARUTO.key);

    await engine.undo();
    await engine.undo();

    expect(decisions.decision('title:rock-lee')).toBe(MarkDecisionKind.Skipped);
    expect(decisions.decision('title:aot')).toBe(MarkDecisionKind.Unsure);
  });

  test('Restore keeps a decision that another tab changed meanwhile', async () => {
    const { ports, decisions } = setup([NARUTO]);
    const engine = await MarkSessionEngine.open(ANIME, ports);

    decisions.rows.set('title:rock-lee', { decision: MarkDecisionKind.Unsure, sent: true });

    const restore = await engine.restore({ key: NARUTO.key, catalogId: 'rock-lee' });

    expect(restore.status).toBe(MarkActionStatus.Conflict);
    expect(decisions.decision('title:rock-lee')).toBe(MarkDecisionKind.Unsure);
  });
});
