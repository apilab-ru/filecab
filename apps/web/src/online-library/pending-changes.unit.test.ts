import { expect, test } from 'vitest';
import { Status, type ServerEntry } from '@filecab/contracts';
import { applyPendingChanges } from './pending-changes';
import { PendingChangeKind } from './models/pending-change';

/** Builds an acknowledged entry with the fields that the display reads. */
function entry(entryId: string, serverVersion: string, rating = 0): ServerEntry {
  return {
    entryId,
    serverVersion,
    rating,
    status: null,
    userTitle: 'Title',
    progress: 0,
    comment: '',
    sources: [],
    updatedAt: '2026-01-01T00:00:00.000Z',
    deleted: false,
  } as unknown as ServerEntry;
}

const at = '2026-12-07T10:00:00.000Z';

test('updates of one entry apply in request order over the acknowledged entry', () => {
  const [shown] = applyPendingChanges(
    [entry('a', '3')],
    [
      { kind: PendingChangeKind.Update, entryId: 'a', patch: { rating: 7 }, at },
      { kind: PendingChangeKind.Update, entryId: 'a', patch: { status: Status.Planned }, at },
    ],
  );

  expect(shown).toMatchObject({
    rating: 7,
    status: Status.Planned,
    serverVersion: '3',
    updatedAt: at,
  });
});

test('a delete hides the entry and a later Undo shows it again', () => {
  const deleted = applyPendingChanges(
    [entry('a', '3'), entry('b', '4')],
    [{ kind: PendingChangeKind.Delete, entryId: 'a' }],
  );
  const restored = applyPendingChanges(
    [entry('a', '3')],
    [
      { kind: PendingChangeKind.Delete, entryId: 'a' },
      { kind: PendingChangeKind.Restore, entryId: 'a', entry: entry('a', '3') },
    ],
  );

  expect(deleted.map(({ entryId }) => entryId)).toEqual(['b']);
  expect(restored.map(({ entryId }) => entryId)).toEqual(['a']);
});

test('a pending create never replaces the entry that the server already returned', () => {
  const shown = applyPendingChanges(
    [entry('a', '9', 5)],
    [{ kind: PendingChangeKind.Create, entryId: 'a', entry: entry('a', '0') }],
  );

  expect(shown).toEqual([entry('a', '9', 5)]);
});
