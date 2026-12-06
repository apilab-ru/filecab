import { expect, test } from 'vitest';
import type { OwnerSnapshot, ServerEntry } from '@filecab/contracts';
import { patchSnapshot } from './patch-snapshot';

/** Builds a cached entry with only the fields that the patch reads. */
function entry(entryId: string, serverVersion: string, deleted = false): ServerEntry {
  return { entryId, serverVersion, deleted } as ServerEntry;
}

const snapshot: OwnerSnapshot = {
  schemaVersion: 1,
  revision: '5',
  entries: [entry('a', '3'), entry('b', '5')],
};

test('acknowledged entries replace, add and remove cached entries and raise the revision', () => {
  const patched = patchSnapshot(snapshot, [
    entry('a', '6'),
    entry('c', '7'),
    entry('b', '8', true),
  ]);

  expect(patched.entries).toEqual([entry('a', '6'), entry('c', '7')]);
  expect(patched.revision).toBe('8');
});

test('an older acknowledgement does not replace a newer cached entry', () => {
  const patched = patchSnapshot(snapshot, [entry('b', '4', true)]);

  expect(patched.entries).toEqual(snapshot.entries);
  expect(patched.revision).toBe('5');
});
