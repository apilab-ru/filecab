import { Category, MarkDecisionKind, MarkSubjectKind, Status } from '@filecab/contracts';
import { expect, test, vi } from 'vitest';
import type { MarkEntryValues, MarkLibraryEntry } from '../../session';
import { addListedTitle, decideListedTitle, withoutLibraryTitles } from './listed-title-actions';

const KEY = { subjectKind: MarkSubjectKind.Title, subjectId: 'c1' };

const SEEN: MarkEntryValues = { status: Status.Complete, progress: 0, rating: 0 };

/** Creates the ports over one stored entry or none. */
function setup(stored: MarkLibraryEntry | null) {
  let entry = stored;
  const create = vi.fn(async (_catalogId: string, _category: Category, values: MarkEntryValues) => {
    entry = { entryId: 'e1', ...values, annotated: false, sent: false };

    return entry;
  });
  const write = vi.fn(async () => {});

  return {
    create,
    write,
    ports: {
      library: {
        read: async () => entry,
        create,
        update: vi.fn(),
        discard: vi.fn(),
        delete: vi.fn(),
      },
      decisions: { read: vi.fn(), write, discard: vi.fn() },
    },
  };
}

test('a double tap adds the title once', async () => {
  const { ports, create } = setup(null);
  const adding = new Set<string>();

  await Promise.all([
    addListedTitle(ports, adding, KEY, Category.Films, SEEN),
    addListedTitle(ports, adding, KEY, Category.Films, SEEN),
  ]);

  expect(create).toHaveBeenCalledTimes(1);
  expect(adding.size).toBe(0);
});

test('keeps an entry that the library already has and clears the decision', async () => {
  const planned = { entryId: 'x', status: Status.Planned, progress: 0, rating: 0 };
  const { ports, create, write } = setup({ ...planned, annotated: false, sent: true });

  expect(await addListedTitle(ports, new Set(), KEY, Category.Films, SEEN)).toBe(false);
  expect(create).not.toHaveBeenCalled();
  expect(write).toHaveBeenCalledWith(KEY, null);
});

test('a decision goes only to a title that the library does not have', async () => {
  const planned = { entryId: 'x', status: Status.Planned, progress: 0, rating: 0 };
  const free = setup(null);
  const taken = setup({ ...planned, annotated: false, sent: true });

  expect(await decideListedTitle(free.ports, KEY, MarkDecisionKind.Unsure)).toBe(true);
  expect(free.write).toHaveBeenCalledWith(KEY, MarkDecisionKind.Unsure);
  expect(await decideListedTitle(taken.ports, KEY, MarkDecisionKind.Unsure)).toBe(false);
  expect(taken.write).toHaveBeenCalledWith(KEY, null);
});

test('the lists leave out a title that the library already has', async () => {
  const entry = { entryId: 'x', status: Status.Planned, progress: 0, rating: 0 };
  const { ports } = setup(null);
  const library = {
    ...ports.library,
    read: async (id: string) =>
      id === 'owned' ? { ...entry, annotated: false, sent: true } : null,
  };
  const decision = MarkDecisionKind.Skipped;
  const free = { subjectKind: MarkSubjectKind.Title, subjectId: 'free', decision };
  const owned = { subjectKind: MarkSubjectKind.Title, subjectId: 'owned', decision };
  const group = { subjectKind: MarkSubjectKind.Franchise, subjectId: 'owned', decision };

  expect(await withoutLibraryTitles(library, [free, owned, group])).toEqual([free, group]);
});

test('a failed clear of the decision does not fail an add that is done', async () => {
  const { ports, create, write } = setup(null);

  write.mockRejectedValueOnce(new Error('offline'));

  expect(await addListedTitle(ports, new Set(), KEY, Category.Films, SEEN)).toBe(true);
  expect(create).toHaveBeenCalledTimes(1);
});

test('a failed add keeps the decision and allows another try', async () => {
  const { ports, create, write } = setup(null);
  const adding = new Set<string>();

  create.mockRejectedValueOnce(new Error('offline'));

  await expect(addListedTitle(ports, adding, KEY, Category.Films, SEEN)).rejects.toThrow();
  expect(write).not.toHaveBeenCalled();
  expect(await addListedTitle(ports, adding, KEY, Category.Films, SEEN)).toBe(true);
});
