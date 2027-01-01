import {
  ApiErrorCode,
  Category,
  MarkDecisionKind,
  MarkPeriodPreset,
  MarkDecisionRejection,
  MarkSubjectKind,
  type MarkDecision,
  type MarkDecisionKey,
  type MarkDecisionList,
  type MarkDecisionWriteRequest,
  type MarkDecisionWriteResponse,
} from '@filecab/contracts';
import { createRxDatabase, type RxJsonSchema } from 'rxdb/plugins/core';
import { getRxStorageMemory } from 'rxdb/plugins/storage-memory';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addWebsiteCollections,
  createLocalDatabase,
  readCollection,
  type LocalDatabase,
  type WebsiteLocalDatabase,
} from './database';
import markDecisionV0Schema from './mark-decision-v0.schema.json';
import { LocalMarkDecisionRepository, markDecisionKey } from './mark-decision-repository';
import { startMarkDecisionSync, syncMarkDecisions } from './mark-decision-sync';
import type { LocalMarkDecision } from './models/local-mark-decision';
import type { MarkDecisionTransport } from './models/mark-decision-transport';
import type { SyncBinding } from './models/sync-models';
import { SyncError } from './sync-error';
import { clearMarkingData } from './marking-data';
import { clearDeviceLibrary } from './sync-session';

const ownerId = '6f1b9c2e-3a4d-4e5f-8a9b-0c1d2e3f4a5b';

const binding: SyncBinding = {
  key: 'device',
  ownerId,
  email: null,
  generation: 1,
  phase: 'linked',
  initialCheckpoint: null,
};

const naruto: MarkDecisionKey = {
  subjectKind: MarkSubjectKind.Franchise,
  subjectId: 'shikimori:naruto',
};

const film: MarkDecisionKey = {
  subjectKind: MarkSubjectKind.Title,
  subjectId: '0B1D2E3F-4A5B-4C6D-8E7F-9A0B1C2D3E4F',
};

const bleach: MarkDecisionKey = {
  subjectKind: MarkSubjectKind.Franchise,
  subjectId: 'shikimori:bleach',
};

let databases: WebsiteLocalDatabase[] = [];

let sequence = 0;

/**
 * Keeps decisions as the server does: the server time wins, a write of the stored value is a
 * no-op, and a decision of a subject in `active` is rejected.
 */
class FakeDecisionServer implements MarkDecisionTransport {
  readonly decisions = new Map<string, MarkDecision>();
  readonly active = new Set<string>();
  readonly writes: MarkDecisionWriteRequest[] = [];
  failure: Error | null = null;
  gate: Promise<void> | null = null;
  listGate: Promise<void> | null = null;
  /** Holds the answer of a write after the server applied it. */
  answerGate: Promise<void> | null = null;
  lists = 0;
  private clock = Date.parse('2027-01-01T00:00:00.000Z');

  async list(): Promise<MarkDecisionList> {
    this.lists += 1;
    const decisions = [...this.decisions.values()];
    await this.listGate;

    if (this.failure) throw this.failure;

    return { schemaVersion: 1, decisions };
  }

  async write(_owner: string, request: MarkDecisionWriteRequest) {
    this.writes.push(structuredClone(request));
    await this.gate;

    if (this.failure) throw this.failure;

    const response: MarkDecisionWriteResponse = { schemaVersion: 1, accepted: [], rejected: [] };

    for (const write of request.decisions) {
      const key = markDecisionKey(write);
      const subject = { subjectKind: write.subjectKind, subjectId: write.subjectId };
      const current = this.decisions.get(key);

      if (write.decision !== null && this.active.has(key)) {
        response.rejected.push({ ...subject, reason: MarkDecisionRejection.ActiveEntry });
        continue;
      }

      if (current?.decision === write.decision) {
        response.accepted.push(current);
        continue;
      }

      const updatedAt = new Date((this.clock += 1000)).toISOString();

      if (write.decision === null) this.decisions.delete(key);
      else this.decisions.set(key, { ...subject, decision: write.decision, updatedAt });

      response.accepted.push({ ...subject, decision: write.decision, updatedAt });
    }

    await this.answerGate;

    return response;
  }
}

/** Opens a website database in memory, linked to the owner unless `guest` is set. */
async function openDatabase(name: string, guest = false): Promise<WebsiteLocalDatabase> {
  const database = await addWebsiteCollections(
    await createLocalDatabase(name, getRxStorageMemory()),
  );
  databases.push(database);

  if (!guest && !(await database.binding.findOne('device').exec()))
    await database.binding.insert(binding);

  return database;
}

/** Returns a database name that no other test uses. */
function uniqueName(): string {
  sequence += 1;

  return `mark-decision-sync-${sequence}`;
}

afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(databases.filter((database) => !database.closed).map((db) => db.close()));
  databases = [];
});

describe('private decision repository and sync', () => {
  it('keeps a write pending until the server acknowledges it', async () => {
    const database = await openDatabase(uniqueName());
    const repository = new LocalMarkDecisionRepository(database);
    const server = new FakeDecisionServer();
    await repository.write([{ ...naruto, decision: MarkDecisionKind.Skipped }]);
    server.failure = new SyncError(ApiErrorCode.InternalError);

    await expect(syncMarkDecisions(database, binding, server)).rejects.toThrow();
    expect(await repository.list()).toEqual([expect.objectContaining({ pending: true })]);

    server.failure = null;
    await syncMarkDecisions(database, binding, server);

    expect(await repository.list()).toEqual([
      {
        key: 'franchise:shikimori:naruto',
        ...naruto,
        decision: MarkDecisionKind.Skipped,
        updatedAt: '2027-01-01T00:00:01.000Z',
        pending: false,
        sent: true,
        acknowledged: null,
        replacedSent: null,
      },
    ]);
  });

  it('sends a retry with the same time and never sends a pending write twice at once', async () => {
    const database = await openDatabase(uniqueName());
    const repository = new LocalMarkDecisionRepository(database);
    const server = new FakeDecisionServer();
    await repository.write([{ ...film, decision: MarkDecisionKind.Unsure }]);
    server.failure = new SyncError(ApiErrorCode.InternalError);
    await expect(syncMarkDecisions(database, binding, server)).rejects.toThrow();
    server.failure = null;

    await Promise.all([
      syncMarkDecisions(database, binding, server),
      syncMarkDecisions(database, binding, server),
    ]);

    expect(server.writes).toHaveLength(2);
    expect(server.writes[1]).toEqual(server.writes[0]);
    expect(server.writes[0]!.decisions[0]!.subjectId).toBe(film.subjectId.toLowerCase());
  });

  it('keeps the server answer of a write in flight when a newer write is discarded', async () => {
    const database = await openDatabase(uniqueName());
    const repository = new LocalMarkDecisionRepository(database);
    const key = markDecisionKey(naruto);
    const server = new FakeDecisionServer();
    let release = () => {};
    server.gate = new Promise((resolve) => (release = resolve));
    await repository.write([{ ...naruto, decision: MarkDecisionKind.Skipped }]);
    const run = syncMarkDecisions(database, binding, server);
    await vi.waitFor(() => expect(server.writes).toHaveLength(1));

    expect(await repository.read(key)).toEqual({ decision: MarkDecisionKind.Skipped, sent: true });
    expect(await repository.discard(key)).toBe(false);

    await repository.write([{ ...naruto, decision: null }]);
    release();
    await run;

    expect(await repository.read(key)).toEqual({ decision: null, sent: false });
    expect(await repository.discard(key)).toBe(true);
    expect(await repository.list()).toEqual([
      expect.objectContaining({
        decision: MarkDecisionKind.Skipped,
        updatedAt: server.decisions.get(key)!.updatedAt,
        pending: false,
      }),
    ]);
  });

  it('discards an unsent write and brings back the acknowledged value', async () => {
    const database = await openDatabase(uniqueName());
    const repository = new LocalMarkDecisionRepository(database);
    const server = new FakeDecisionServer();
    await repository.write([{ ...film, decision: MarkDecisionKind.Unsure }]);
    await syncMarkDecisions(database, binding, server);
    server.writes.length = 0;
    await repository.write([
      { ...film, decision: MarkDecisionKind.Skipped },
      { ...naruto, decision: MarkDecisionKind.Skipped },
    ]);

    expect(await repository.discard(markDecisionKey(film))).toBe(true);
    expect(await repository.discard(markDecisionKey(naruto))).toBe(true);
    await syncMarkDecisions(database, binding, server);

    expect(await repository.list()).toEqual([
      expect.objectContaining({ decision: MarkDecisionKind.Unsure, pending: false }),
    ]);
    expect(server.writes).toEqual([]);
  });

  it('brings back a sent write when its unsent replacement is discarded', async () => {
    const database = await openDatabase(uniqueName());
    const repository = new LocalMarkDecisionRepository(database);
    const key = markDecisionKey(naruto);
    const server = new FakeDecisionServer();
    let release = () => {};
    server.gate = new Promise((resolve) => (release = resolve));
    server.failure = new SyncError(ApiErrorCode.InternalError);
    await repository.write([{ ...naruto, decision: MarkDecisionKind.Skipped }]);
    const run = syncMarkDecisions(database, binding, server);
    await vi.waitFor(() => expect(server.writes).toHaveLength(1));

    await repository.write([{ ...naruto, decision: MarkDecisionKind.Unsure }]);
    expect(await repository.discard(key)).toBe(true);
    release();
    await expect(run).rejects.toThrow();

    expect(await repository.read(key)).toEqual({ decision: MarkDecisionKind.Skipped, sent: true });

    server.failure = null;
    server.gate = null;
    await syncMarkDecisions(database, binding, server);

    expect(server.decisions.get(key)?.decision).toBe(MarkDecisionKind.Skipped);
    expect(await repository.list()).toEqual([
      expect.objectContaining({ decision: MarkDecisionKind.Skipped, pending: false }),
    ]);
  });

  it('holds an active entry rejection until the library push and then sends it again', async () => {
    const database = await openDatabase(uniqueName());
    const repository = new LocalMarkDecisionRepository(database);
    const server = new FakeDecisionServer();
    const onRejected = vi.fn();
    server.active.add(markDecisionKey(film));
    const sync = startMarkDecisionSync(database, binding, server, { onRejected });
    sync.libraryStatus('syncing');
    await repository.write([{ ...film, decision: MarkDecisionKind.Skipped }]);
    await sync.sync();

    expect(await repository.list()).toEqual([expect.objectContaining({ pending: true })]);

    // The library push deletes the entry on the server.
    server.active.clear();
    sync.libraryStatus('idle');

    await vi.waitFor(async () =>
      expect(await repository.list()).toEqual([
        expect.objectContaining({ decision: MarkDecisionKind.Skipped, pending: false }),
      ]),
    );
    expect(onRejected).not.toHaveBeenCalled();
    sync.stop();
  });

  it('sends no batch that storage could not mark as sent', async () => {
    const database = await openDatabase(uniqueName());
    const repository = new LocalMarkDecisionRepository(database);
    const server = new FakeDecisionServer();
    await repository.write([{ ...naruto, decision: MarkDecisionKind.Skipped }]);
    vi.spyOn(database.markDecisions, 'bulkUpsert').mockResolvedValueOnce({
      success: [],
      error: [{ status: 409 } as never],
    });

    await expect(syncMarkDecisions(database, binding, server)).rejects.toThrow(
      'STORAGE_UNAVAILABLE',
    );
    expect(server.writes).toEqual([]);
    expect(await repository.read(markDecisionKey(naruto))).toEqual({
      decision: MarkDecisionKind.Skipped,
      sent: false,
    });
  });

  it('sends a held decision again when the library pushes during its request', async () => {
    const database = await openDatabase(uniqueName());
    const repository = new LocalMarkDecisionRepository(database);
    const server = new FakeDecisionServer();
    const sync = startMarkDecisionSync(database, binding, server, { debounceMs: 60000 });
    await sync.sync();
    server.active.add(markDecisionKey(film));
    let release = () => {};
    server.answerGate = new Promise((resolve) => (release = resolve));
    await repository.write([{ ...film, decision: MarkDecisionKind.Skipped }]);
    void sync.sync();
    await vi.waitFor(() => expect(server.writes).toHaveLength(1));

    // The library pushes the entry deletion while the decision request is in flight.
    sync.libraryStatus('syncing');
    server.active.clear();
    sync.libraryStatus('idle');
    server.answerGate = null;
    release();

    await vi.waitFor(async () =>
      expect(await repository.list()).toEqual([
        expect.objectContaining({ decision: MarkDecisionKind.Skipped, pending: false }),
      ]),
    );
    sync.stop();
  });

  it('writes no server decisions back when the list answer arrives after a clear', async () => {
    const database = await openDatabase(uniqueName());
    const server = new FakeDecisionServer();
    server.decisions.set(markDecisionKey(naruto), {
      ...naruto,
      decision: MarkDecisionKind.Skipped,
      updatedAt: '2027-02-01T00:00:00.000Z',
    });
    let release = () => {};
    server.listGate = new Promise((resolve) => (release = resolve));
    const run = syncMarkDecisions(database, binding, server);
    await vi.waitFor(() => expect(server.lists).toBe(1));

    const clear = clearMarkingData(database);
    release();
    await Promise.all([run, clear]);

    expect(await readCollection(database.markDecisions)).toEqual([]);
  });

  it('sends nothing after the sync stops', async () => {
    const database = await openDatabase(uniqueName());
    const server = new FakeDecisionServer();
    await new LocalMarkDecisionRepository(database).write([
      { ...naruto, decision: MarkDecisionKind.Skipped },
    ]);

    await syncMarkDecisions(database, binding, server, { stopped: () => true });

    expect(server.writes).toEqual([]);
    expect(server.lists).toBe(0);
  });

  it('drops a rejected write and keeps the server value', async () => {
    const database = await openDatabase(uniqueName());
    const repository = new LocalMarkDecisionRepository(database);
    const server = new FakeDecisionServer();
    server.decisions.set(markDecisionKey(film), {
      ...film,
      subjectId: film.subjectId.toLowerCase(),
      decision: MarkDecisionKind.Unsure,
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    server.active.add(markDecisionKey(film));
    await repository.write([{ ...film, decision: MarkDecisionKind.Skipped }]);
    const { rejected } = await syncMarkDecisions(database, binding, server);

    expect(rejected).toEqual([
      expect.objectContaining({ reason: MarkDecisionRejection.ActiveEntry }),
    ]);
    expect(await repository.list()).toEqual([
      expect.objectContaining({ decision: MarkDecisionKind.Unsure, pending: false }),
    ]);
  });

  it('replaces the acknowledged rows with the server list and keeps the pending rows', async () => {
    const database = await openDatabase(uniqueName());
    const repository = new LocalMarkDecisionRepository(database);
    const server = new FakeDecisionServer();
    await repository.write([{ ...film, decision: MarkDecisionKind.Skipped }]);
    await syncMarkDecisions(database, binding, server);
    // Another device clears the film and skips the franchise.
    server.decisions.clear();
    server.decisions.set(markDecisionKey(naruto), {
      ...naruto,
      decision: MarkDecisionKind.Skipped,
      updatedAt: '2027-02-01T00:00:00.000Z',
    });
    let release = () => {};
    server.listGate = new Promise((resolve) => (release = resolve));
    const run = syncMarkDecisions(database, binding, server);
    await vi.waitFor(() => expect(server.lists).toBe(2));

    await repository.write([{ ...bleach, decision: MarkDecisionKind.Unsure }]);
    release();
    await run;

    expect((await repository.list()).map((row) => [row.key, row.pending])).toEqual([
      ['franchise:shikimori:naruto', false],
      ['franchise:shikimori:bleach', true],
    ]);
  });

  it('sends more than 500 pending writes in batches of 500', async () => {
    const database = await openDatabase(uniqueName());
    const repository = new LocalMarkDecisionRepository(database);
    const server = new FakeDecisionServer();
    await repository.write(
      Array.from({ length: 501 }, (_, index) => ({
        subjectKind: MarkSubjectKind.Franchise,
        subjectId: `shikimori:${index}`,
        decision: MarkDecisionKind.Skipped,
      })),
    );
    await syncMarkDecisions(database, binding, server);

    expect(server.writes.map((request) => request.decisions.length)).toEqual([500, 1]);
    expect((await repository.list()).every((row) => !row.pending)).toBe(true);
  });

  it('keeps an offline write after a reload and sends it on open', async () => {
    const name = uniqueName();
    const first = await openDatabase(name);
    await new LocalMarkDecisionRepository(first).write([
      { ...naruto, decision: MarkDecisionKind.Unsure },
    ]);
    await first.close();
    const second = await openDatabase(name);
    const server = new FakeDecisionServer();
    const sync = startMarkDecisionSync(second, binding, server);
    await sync.sync();
    sync.stop();

    expect(server.writes[0]!.decisions).toEqual([
      expect.objectContaining({ ...naruto, decision: MarkDecisionKind.Unsure }),
    ]);
    expect(await new LocalMarkDecisionRepository(second).list()).toEqual([
      expect.objectContaining({ pending: false }),
    ]);
  });

  it('sends a local change after the debounce and syncs again on reconnect', async () => {
    vi.stubGlobal('window', new EventTarget());
    const database = await openDatabase(uniqueName());
    const server = new FakeDecisionServer();
    const list = vi.spyOn(server, 'list');
    const sync = startMarkDecisionSync(database, binding, server, { debounceMs: 10 });
    await sync.sync();
    await new LocalMarkDecisionRepository(database).write([
      { ...naruto, decision: MarkDecisionKind.Skipped },
    ]);

    await vi.waitFor(() => expect(server.decisions.size).toBe(1));

    const reads = list.mock.calls.length;
    window.dispatchEvent(new Event('online'));

    await vi.waitFor(() => expect(list.mock.calls.length).toBe(reads + 1));
    sync.stop();
  });

  it('treats a pending write of decision schema 0 as sent after the migration', async () => {
    const name = uniqueName();
    const raw = await createRxDatabase({ name, storage: getRxStorageMemory() });
    const { markDecisions } = await raw.addCollections({
      markDecisions: {
        schema: markDecisionV0Schema as RxJsonSchema<
          Omit<LocalMarkDecision, 'sent' | 'acknowledged'>
        >,
      },
    });
    await markDecisions.insert({
      key: markDecisionKey(naruto),
      ...naruto,
      decision: MarkDecisionKind.Skipped,
      updatedAt: '2026-12-28T10:00:00.000Z',
      pending: true,
    });
    await raw.close();
    const repository = new LocalMarkDecisionRepository(await openDatabase(name));

    expect(await repository.read(markDecisionKey(naruto))).toEqual({
      decision: MarkDecisionKind.Skipped,
      sent: true,
    });
    expect(await repository.discard(markDecisionKey(naruto))).toBe(false);
  });

  it('stores and sends no decisions in a guest library', async () => {
    const database = await openDatabase(uniqueName(), true);
    const server = new FakeDecisionServer();

    await expect(
      new LocalMarkDecisionRepository(database).write([
        { ...naruto, decision: MarkDecisionKind.Skipped },
      ]),
    ).rejects.toThrow('NOT_FOUND');
    await expect(syncMarkDecisions(database, binding, server)).rejects.toThrow();
    expect(await readCollection(database.markDecisions)).toEqual([]);
    expect(server.writes).toEqual([]);
  });

  it('deletes the decisions and sessions with the library of a deleted account', async () => {
    const database = await openDatabase(uniqueName());
    await new LocalMarkDecisionRepository(database).write([
      { ...naruto, decision: MarkDecisionKind.Skipped },
    ]);
    await database.markSessions.insert({
      key: 'anime|all||',
      category: Category.Anime,
      period: MarkPeriodPreset.All,
      genre: null,
      country: null,
      items: [],
      exhausted: false,
      processedKeys: [],
      undo: [],
      state: {},
      createdAt: 1,
      updatedAt: 1,
    });
    await clearDeviceLibrary(database as unknown as LocalDatabase, ownerId);

    expect(await readCollection(database.markDecisions)).toEqual([]);
    expect(await readCollection(database.markSessions)).toEqual([]);
  });
});
