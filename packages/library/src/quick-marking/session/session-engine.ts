import {
  MarkDecisionKind,
  type MarkSession,
  type MarkSessionItem,
  type MarkSessionRequest,
  MarkSubjectKind,
  type ReleaseState,
  Status,
} from '@filecab/contracts';
import { skippableKeys } from './bulk-skip';
import { revertOperation } from './compensation';
import {
  type MarkTitleContext,
  sameEntryValues,
  seenEntryValues,
  statusEntryValues,
} from './entry-values';
import { markSessionFilterKey, normalizeMarkSessionRequest } from './filter-key';
import { seenAllSeriesIds, wantToWatchMemberId } from './franchise-members';
import {
  addedInSession,
  firstUnansweredKey,
  inLibraryBefore,
  itemOutcome,
  processedKeys,
  sessionItem,
  sessionProgress,
} from './item-outcome';
import type { MarkEntryValues, MarkSessionPorts } from './models/mark-session-ports';
import {
  type MarkActionResult,
  MarkActionStatus,
  MarkChangeKind,
  type MarkConflict,
  type MarkEntryChange,
  type MarkFinalizeResult,
  type MarkItemOutcome,
  MarkOperationKind,
  type MarkSessionProgressCount,
  type MarkSessionRecord,
  type MarkSessionSummary,
  type MarkSkipResult,
  type MarkUndoResult,
} from './models/mark-session-state';
import { sessionSummary } from './session-summary';
import { addKey, entryValues, MarkSessionWriter } from './session-writer';
import { itemCatalogIds, itemDecisionKey, subjectKeyText, titleDecisionKey } from './subject-key';

/** Selects a title, or one member of a franchise with `catalogId`. */
export interface MarkTarget {
  key: string;
  /** A member of the franchise. Omit it for a title and for the whole group. */
  catalogId?: string;
}

/**
 * The number of server sessions that one start reads. A session has no item left only when the
 * library has all its titles and the server does not know it yet.
 */
const SESSION_START_ATTEMPTS = 5;

/** Returns a new record of a frozen server session. */
function createRecord(
  request: MarkSessionRequest,
  session: MarkSession,
  now: number,
): MarkSessionRecord {
  return {
    key: markSessionFilterKey(request),
    category: request.category,
    period: request.period,
    genre: request.genre,
    country: request.country,
    items: session.items,
    exhausted: session.exhausted,
    processedKeys: [],
    undo: [],
    state: { entries: {}, decisions: {}, externalKeys: [], failedKeys: [], addedEntryIds: [] },
    createdAt: now,
    updatedAt: now,
  };
}

/** Returns the known entry fields of a title, or null. */
function knownValues(record: MarkSessionRecord, catalogId: string): MarkEntryValues | null {
  return entryValues(record.state.entries[catalogId]);
}

/** Returns the earliest change of a subject in the Undo stack: its `before` is the prior state. */
function firstChange(record: MarkSessionRecord, kind: MarkChangeKind, subject: string) {
  for (const operation of record.undo) {
    const change = operation.changes.find((candidate) => {
      if (candidate.kind !== kind) return false;

      if (candidate.kind === MarkChangeKind.Entry) return candidate.catalogId === subject;

      return subjectKeyText(candidate) === subject;
    });

    if (change) return change;
  }

  return undefined;
}

/**
 * Returns the Seen change that a score joins: the latest operation added the entry of this title,
 * so one Undo reverts the mark and the score.
 */
function joinedSeenChange(
  record: MarkSessionRecord,
  key: string,
  catalogId: string,
): MarkEntryChange | undefined {
  const latest = record.undo.at(-1);
  const change = latest?.changes.at(-1);

  if (latest?.kind !== MarkOperationKind.Mark || latest.itemKeys[0] !== key) return undefined;

  if (change?.kind !== MarkChangeKind.Entry || change.catalogId !== catalogId) return undefined;

  // A newer edit from elsewhere stays visible as its own step, so the score gets its own operation.
  if (!sameEntryValues(change.after, knownValues(record, catalogId))) return undefined;

  return change.before === null ? change : undefined;
}

/**
 * Removes the items that the library already has from a session that opens, with their failures and
 * their Undo records. Returns true when it removed an item.
 */
function removeLibraryItems(record: MarkSessionRecord): boolean {
  const kept = record.items.filter((item) => !inLibraryBefore(record, item));

  if (kept.length === record.items.length) return false;

  const keys = new Set(kept.map((item) => item.key));

  record.items = kept;
  record.state.failedKeys = record.state.failedKeys.filter((key) => keys.has(key));
  record.state.externalKeys = record.state.externalKeys.filter((key) => keys.has(key));
  record.undo = record.undo.filter((operation) => operation.itemKeys.some((key) => keys.has(key)));

  return true;
}

/** Removes a key from a key list. */
function removeKey(keys: string[], key: string) {
  const index = keys.indexOf(key);

  if (index >= 0) keys.splice(index, 1);
}

/** Returns the result of an action without conflicts. */
function result(status: MarkActionStatus, conflicts: MarkConflict[] = []): MarkActionResult {
  return { status, conflicts };
}

/**
 * Keeps one frozen quick marking session of one filter combination: the outcomes, the progress,
 * the Undo stack and the resume state. Grid and Cards share it. Actions run one after another.
 * Each action rechecks the item before it writes, so a newer change from elsewhere stays.
 */
export class MarkSessionEngine {
  private record: MarkSessionRecord;
  private readonly pending = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private queue: Promise<unknown> = Promise.resolve();
  private finished = false;

  private constructor(
    private readonly ports: MarkSessionPorts,
    record: MarkSessionRecord,
  ) {
    this.record = record;
  }

  /**
   * Resumes the unfinished session of the filters, or starts a new session on the server. Both
   * read the current state of the items first and leave out the items that the library already has.
   */
  static async open(
    request: MarkSessionRequest,
    ports: MarkSessionPorts,
  ): Promise<MarkSessionEngine> {
    const normalized = normalizeMarkSessionRequest(request);
    const key = markSessionFilterKey(normalized);

    // The lock keeps two tabs from starting two sessions of the same filters.
    return ports.storage.exclusive(key, async () => {
      const stored = await ports.storage.load(key);
      const resumed = stored && (await MarkSessionEngine.resume(stored, ports));

      if (resumed) return new MarkSessionEngine(ports, resumed);

      return new MarkSessionEngine(ports, await MarkSessionEngine.start(normalized, ports));
    });
  }

  /**
   * Returns the stored session without the items that came into the library meanwhile, or null when
   * no item is left.
   */
  private static async resume(
    stored: MarkSessionRecord,
    ports: MarkSessionPorts,
  ): Promise<MarkSessionRecord | null> {
    const record = structuredClone(stored);
    const writer = new MarkSessionWriter(ports, record, {
      kind: MarkOperationKind.Mark,
      itemKeys: [],
      changes: [],
    });
    const conflicts: MarkConflict[] = [];

    for (const item of record.items) conflicts.push(...(await writer.observe(item)));

    const removed = removeLibraryItems(record);

    if (record.items.length === 0) {
      await ports.storage.remove(record.key);

      return null;
    }

    if (removed || conflicts.length > 0) {
      record.processedKeys = processedKeys(record);
      await ports.storage.save(record);
    }

    return record;
  }

  /**
   * Starts a new session. A session with no item left asks the server for the next one. After too
   * many of them it fails, so the page offers Retry and does not claim that all titles are done.
   */
  private static async start(
    normalized: MarkSessionRequest,
    ports: MarkSessionPorts,
  ): Promise<MarkSessionRecord> {
    for (let attempt = 1; ; attempt += 1) {
      const record = await MarkSessionEngine.startOne(normalized, ports);

      if (record.items.length > 0 || record.exhausted) return record;

      if (attempt >= SESSION_START_ATTEMPTS) throw new Error('The library has all titles so far');
    }
  }

  /** Reads one session of the server and the current state of its items, and stores it. */
  private static async startOne(
    normalized: MarkSessionRequest,
    ports: MarkSessionPorts,
  ): Promise<MarkSessionRecord> {
    const session = await ports.server.start(normalized);
    const record = createRecord(normalized, session, ports.now());
    const writer = new MarkSessionWriter(ports, record, {
      kind: MarkOperationKind.Mark,
      itemKeys: [],
      changes: [],
    });

    for (const item of record.items) await writer.observe(item, false);

    removeLibraryItems(record);
    record.processedKeys = processedKeys(record);

    if (record.items.length > 0) await ports.storage.save(record);

    return record;
  }

  /** The current record. A change replaces the object. */
  get snapshot(): MarkSessionRecord {
    return this.record;
  }

  /** Calls the listener after each change. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);

    return () => this.listeners.delete(listener);
  }

  /** Returns true while an action of the item waits or runs. */
  isPending(key: string): boolean {
    return this.pending.has(key);
  }

  /** Returns the current outcome of an item, or undefined for an unknown key. */
  outcome(key: string): MarkItemOutcome | undefined {
    const item = sessionItem(this.record, key);

    return item && itemOutcome(this.record, item);
  }

  progress(): MarkSessionProgressCount {
    return sessionProgress(this.record);
  }

  /** Returns the first unanswered item in the frozen order, or null when all are answered. */
  firstUnansweredKey(): string | null {
    return firstUnansweredKey(this.record);
  }

  /** Returns the items that a bulk skip of the keys would skip. */
  skippableKeys(keys: string[]): string[] {
    return skippableKeys(this.record, keys, this.pending);
  }

  summary(): MarkSessionSummary {
    return sessionSummary(this.record);
  }

  canUndo(): boolean {
    return this.record.undo.length > 0;
  }

  /** Marks a title or a member as Seen: Watched or Watching by the release state. */
  markSeen(target: MarkTarget): Promise<MarkActionResult> {
    return this.change(target, MarkOperationKind.Mark, async (writer, item, catalogId, context) => {
      const previous = knownValues(writer.record, catalogId);

      await writer.addEntry(item, catalogId, seenEntryValues(context, previous));

      return MarkActionStatus.Applied;
    });
  }

  /** Sets a library status of a title or a member, for example Planned from Want to watch. */
  setStatus(target: MarkTarget, status: Status): Promise<MarkActionResult> {
    return this.change(target, MarkOperationKind.Mark, async (writer, item, catalogId, context) => {
      const previous = knownValues(writer.record, catalogId);

      await writer.addEntry(item, catalogId, statusEntryValues(context, status, previous));

      return MarkActionStatus.Applied;
    });
  }

  /**
   * Sets the score of a title or a member. Without an entry, it also marks Seen. A score right after
   * the Seen mark of the same title joins that mark, so one Undo reverts both.
   */
  rate(target: MarkTarget, rating: number): Promise<MarkActionResult> {
    return this.change(target, MarkOperationKind.Rate, async (writer, item, catalogId, context) => {
      const known = knownValues(writer.record, catalogId);
      const values: MarkEntryValues = known
        ? { ...known, rating }
        : { ...seenEntryValues(context, null), rating };
      const seenChange = joinedSeenChange(writer.record, item.key, catalogId);

      if (seenChange) {
        const latest = writer.record.undo.at(-1)!;
        const joined = new MarkSessionWriter(this.ports, writer.record, { ...latest, changes: [] });

        await joined.setEntry(catalogId, values);
        seenChange.after = values;
        latest.kind = MarkOperationKind.Rate;

        return MarkActionStatus.Applied;
      }

      await writer.addEntry(item, catalogId, values);

      return MarkActionStatus.Applied;
    });
  }

  /**
   * Sets Not seen or Don't remember. On a title or a member, the decision replaces an entry that
   * this session added. On a group, it stores the group decision only, and it replaces the member
   * entries that this session added. An entry from elsewhere is protected.
   */
  decide(target: MarkTarget, decision: MarkDecisionKind): Promise<MarkActionResult> {
    return this.run(target.key, MarkOperationKind.Mark, async (writer, item) => {
      const group = item.subjectKind === MarkSubjectKind.Franchise && !target.catalogId;
      const catalogId = target.catalogId ?? item.catalogId;
      const catalogIds = group ? itemCatalogIds(item) : [catalogId];
      const entryIds = catalogIds.filter((id) => writer.record.state.entries[id]);

      for (const id of entryIds) {
        const block = await writer.removalBlock(id);

        if (block) return block;
      }

      for (const id of entryIds) await writer.setEntry(id, null);

      await writer.setDecision(
        group ? itemDecisionKey(item) : titleDecisionKey(catalogId),
        decision,
      );

      return MarkActionStatus.Applied;
    });
  }

  /**
   * Restores the state before this session of a title or a member: a tap again on a mark made
   * here, or an uncheck in the group panel. On a group, it restores the group decision. Entries
   * from elsewhere and entries with a newer edit from elsewhere stay.
   */
  clear(target: MarkTarget): Promise<MarkActionResult> {
    return this.run(target.key, MarkOperationKind.Clear, async (writer, item) => {
      const group = item.subjectKind === MarkSubjectKind.Franchise && !target.catalogId;
      const catalogId = target.catalogId ?? item.catalogId;
      const decisionKey = group ? itemDecisionKey(item) : titleDecisionKey(catalogId);

      if (!group) {
        const entry = firstChange(writer.record, MarkChangeKind.Entry, catalogId);

        if (entry?.kind === MarkChangeKind.Entry) {
          const block = await writer.removalBlock(catalogId);

          if (block) return block;

          await writer.setEntry(catalogId, entry.before);
        }
      }

      const decision = firstChange(
        writer.record,
        MarkChangeKind.Decision,
        subjectKeyText(decisionKey),
      );

      if (decision?.kind === MarkChangeKind.Decision)
        await writer.setDecision(decisionKey, decision.before);

      return writer.operation.changes.length > 0
        ? MarkActionStatus.Applied
        : MarkActionStatus.Unchanged;
    });
  }

  /**
   * Clears the private decision of a title or a member, also a decision from before this
   * session: Restore. Without `catalogId`, it clears the decision of the item. Undo returns it.
   */
  restore(target: MarkTarget): Promise<MarkActionResult> {
    return this.run(target.key, MarkOperationKind.Restore, async (writer, item) => {
      const key = target.catalogId ? titleDecisionKey(target.catalogId) : itemDecisionKey(item);

      await writer.setDecision(key, null);

      return writer.operation.changes.length > 0
        ? MarkActionStatus.Applied
        : MarkActionStatus.Unchanged;
    });
  }

  /**
   * Marks the eligible released series of a group as Seen in one operation. Members with an
   * entry or with an individual decision stay as they are.
   */
  seenAllSeries(key: string): Promise<MarkActionResult> {
    return this.run(key, MarkOperationKind.Group, async (writer, item) => {
      const facts = await this.ports.catalog.facts(itemCatalogIds(item));
      const memberIds = seenAllSeriesIds(writer.record, item, facts);

      if (memberIds.length === 0) return MarkActionStatus.Unchanged;

      for (const catalogId of memberIds) {
        const member = item.members.find((candidate) => candidate.catalogId === catalogId);
        const context = this.context(member?.releaseState ?? null, facts[catalogId]);

        await writer.addEntry(item, catalogId, seenEntryValues(context, null));
      }

      return MarkActionStatus.Applied;
    });
  }

  /** Marks the eligible released series of a group as Not seen in one operation. */
  notSeenAllSeries(key: string): Promise<MarkActionResult> {
    return this.run(key, MarkOperationKind.Group, async (writer, item) => {
      const facts = await this.ports.catalog.facts(itemCatalogIds(item));
      const memberIds = seenAllSeriesIds(writer.record, item, facts);

      if (memberIds.length === 0) return MarkActionStatus.Unchanged;

      for (const catalogId of memberIds)
        await writer.setDecision(titleDecisionKey(catalogId), MarkDecisionKind.Skipped);

      return MarkActionStatus.Applied;
    });
  }

  /**
   * Sets Planned. On a group, it targets the first released series. A group without a released
   * series gives NeedsSelection, so the panel opens.
   */
  async wantToWatch(target: MarkTarget): Promise<MarkActionResult> {
    const item = sessionItem(this.record, target.key);

    if (item?.subjectKind !== MarkSubjectKind.Franchise || target.catalogId)
      return this.setStatus(target, Status.Planned);

    const facts = await this.ports.catalog.facts(itemCatalogIds(item));
    const catalogId = wantToWatchMemberId(this.record, item, facts);

    if (!catalogId) return result(MarkActionStatus.NeedsSelection);

    return this.setStatus({ key: target.key, catalogId }, Status.Planned);
  }

  /**
   * Skips the unanswered items of the keys as Not seen, in one operation: a page in Grid or the
   * remaining items in Cards. It never skips Don't remember, failed, pending or changed items.
   */
  skip(keys: string[]): Promise<MarkSkipResult> {
    return this.enqueue(async () => {
      if (this.finished) return { ...result(MarkActionStatus.Unchanged), count: 0 };

      const draft = structuredClone(this.record);
      const writer = new MarkSessionWriter(this.ports, draft, {
        kind: MarkOperationKind.Skip,
        itemKeys: [],
        changes: [],
      });
      const conflicts: MarkConflict[] = [];
      let failed = false;

      for (const key of skippableKeys(draft, keys, this.pending)) {
        const item = sessionItem(draft, key)!;
        const found = await writer.observe(item);

        if (found.length > 0) {
          conflicts.push(...found);

          continue;
        }

        try {
          await writer.setDecision(itemDecisionKey(item), MarkDecisionKind.Skipped);
          writer.operation.itemKeys.push(key);
          removeKey(draft.state.failedKeys, key);
        } catch {
          failed = true;
          addKey(draft.state.failedKeys, key);
        }
      }

      await this.commit(writer);

      const count = writer.operation.itemKeys.length;

      if (failed) return { status: MarkActionStatus.Failed, conflicts, count };

      if (count === 0 && conflicts.length > 0)
        return { status: MarkActionStatus.Conflict, conflicts, count };

      return {
        status: count > 0 ? MarkActionStatus.Applied : MarkActionStatus.Unchanged,
        conflicts,
        count,
      };
    });
  }

  /**
   * Reverts the latest operation. It works without a count limit or timer until the session is
   * finished, also after a reload. A newer edit from elsewhere stays and gives a conflict. With
   * `skipKey`, it reverts only the bulk skip that starts with this item: when another action is the
   * latest one now, for example of another tab, it changes nothing.
   */
  undo(skipKey?: string): Promise<MarkUndoResult> {
    return this.enqueue(async () => {
      const draft = structuredClone(this.record);
      const operation = draft.undo.at(-1);

      const other =
        skipKey !== undefined &&
        (operation?.kind !== MarkOperationKind.Skip || operation.itemKeys[0] !== skipKey);

      if (this.finished || !operation || other)
        return { undone: false, revisitKey: null, conflicts: [], failed: false };

      const conflicts: MarkConflict[] = [];
      let failed = false;

      try {
        await revertOperation(this.ports, draft, operation, conflicts);
        draft.undo.pop();
      } catch {
        failed = true;
      }

      await this.save(draft);

      // A bulk skip can hold items that the session does not show any more.
      const revisitKey = operation.itemKeys.find((key) => sessionItem(draft, key)) ?? null;

      return { undone: !failed, revisitKey, conflicts, failed };
    });
  }

  /**
   * Reads the current state of all items and keeps the changes from other devices or tabs. Call it
   * after a library or decision change and after a resume.
   */
  refresh(): Promise<MarkConflict[]> {
    return this.enqueue(async () => {
      if (this.finished) return [];

      const draft = structuredClone(this.record);
      const writer = new MarkSessionWriter(this.ports, draft, {
        kind: MarkOperationKind.Mark,
        itemKeys: [],
        changes: [],
      });
      const conflicts: MarkConflict[] = [];

      for (const item of draft.items) conflicts.push(...(await writer.observe(item)));

      if (conflicts.length > 0) await this.save(draft);

      return conflicts;
    });
  }

  /** Leaves a failed item unanswered for a future session. */
  leaveUnanswered(key: string): Promise<void> {
    return this.enqueue(async () => {
      if (this.finished || !this.record.state.failedKeys.includes(key)) return;

      const draft = structuredClone(this.record);

      removeKey(draft.state.failedKeys, key);
      await this.save(draft);
    });
  }

  /**
   * Finishes the session after Done, Rate added, Open library or another session. Failed items
   * block it until the owner retries them or leaves them unanswered. It deletes the order, the
   * processed keys and the Undo records. The entries and the decisions stay.
   */
  finalize(options: { leaveFailed?: boolean } = {}): Promise<MarkFinalizeResult> {
    return this.enqueue(async () => {
      const summary = sessionSummary(this.record);
      const failedKeys = [...this.record.state.failedKeys];

      if (!this.finished && failedKeys.length > 0 && !options.leaveFailed)
        return { finished: false, failedKeys, summary };

      if (!this.finished) {
        await this.ports.storage.remove(this.record.key);
        this.finished = true;
        this.emit();
      }

      return { finished: true, failedKeys: [], summary };
    });
  }

  /** Returns the rule context of a title or a member. */
  private context(
    releaseState: ReleaseState | null,
    facts: MarkTitleContext['facts'],
  ): MarkTitleContext {
    return { category: this.record.category, releaseState, facts };
  }

  /**
   * Runs a library change of a title or a member. An entry that this session did not add is
   * protected.
   */
  private change(
    target: MarkTarget,
    kind: MarkOperationKind,
    body: (
      writer: MarkSessionWriter,
      item: MarkSessionItem,
      catalogId: string,
      context: MarkTitleContext,
    ) => Promise<MarkActionStatus>,
  ): Promise<MarkActionResult> {
    return this.run(target.key, kind, async (writer, item) => {
      const catalogId = target.catalogId ?? item.catalogId;

      if (item.subjectKind === MarkSubjectKind.Franchise && !target.catalogId)
        return MarkActionStatus.NeedsSelection;

      if (writer.record.state.entries[catalogId] && !addedInSession(writer.record, catalogId))
        return MarkActionStatus.Protected;

      const member = item.members.find((candidate) => candidate.catalogId === catalogId);
      const facts = await this.ports.catalog.facts([catalogId]);
      const context = this.context(
        member ? member.releaseState : item.releaseState,
        facts[catalogId],
      );

      return body(writer, item, catalogId, context);
    });
  }

  /**
   * Runs one action of one item in the queue: the recheck, the writes, the Undo record and the
   * save. A failed write keeps the item failed and keeps the writes that are done.
   */
  private run(
    key: string,
    kind: MarkOperationKind,
    body: (writer: MarkSessionWriter, item: MarkSessionItem) => Promise<MarkActionStatus>,
  ): Promise<MarkActionResult> {
    this.pending.add(key);
    this.emit();

    return this.enqueue(async () => {
      try {
        const item = sessionItem(this.record, key);

        if (this.finished || !item) return result(MarkActionStatus.Unchanged);

        const draft = structuredClone(this.record);
        const writer = new MarkSessionWriter(this.ports, draft, {
          kind,
          itemKeys: [key],
          changes: [],
        });
        const conflicts = await writer.observe(item);

        if (conflicts.length > 0) {
          await this.save(draft);

          return result(MarkActionStatus.Conflict, conflicts);
        }

        let status: MarkActionStatus;

        try {
          status = await body(writer, item);
        } catch {
          status = MarkActionStatus.Failed;
        }

        if (status === MarkActionStatus.Failed) addKey(draft.state.failedKeys, key);
        else if (status === MarkActionStatus.Applied) removeKey(draft.state.failedKeys, key);

        await this.commit(writer);

        return result(status);
      } finally {
        this.pending.delete(key);
        this.emit();
      }
    });
  }

  /** Adds the operation of a writer to the Undo stack when it has changes, then saves. */
  private async commit(writer: MarkSessionWriter) {
    const { record, operation } = writer;

    if (operation.changes.length > 0 && !record.undo.includes(operation))
      record.undo.push(operation);

    await this.save(record);
  }

  /** Stores a changed record and tells the listeners. */
  private async save(record: MarkSessionRecord) {
    record.processedKeys = processedKeys(record);
    record.updatedAt = this.ports.now();
    this.record = { ...record };
    await this.ports.storage.save(this.record);
    this.emit();
  }

  /** Takes the stored record. A missing record of a started session means another tab finished it. */
  private async reload() {
    if (this.finished) return;

    const stored = await this.ports.storage.load(this.record.key);

    if (stored) this.record = stored;
    else if (this.record.items.length > 0) this.finished = true;
  }

  /** Runs a task after the earlier tasks. */
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    // Other tabs share the stored session. Each task holds the lock of the filters and starts from
    // the stored record, so no tab drops the actions of another tab.
    const locked = () =>
      this.ports.storage.exclusive(this.record.key, async () => {
        await this.reload();

        return task();
      });
    const next = this.queue.then(locked, locked);

    this.queue = next.catch(() => undefined);

    return next;
  }

  private emit() {
    for (const listener of this.listeners) listener();
  }
}
