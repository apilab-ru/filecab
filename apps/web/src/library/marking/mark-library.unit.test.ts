import type { LocalEntry } from '@filecab/local-library';
import { describe, expect, test, vi } from 'vitest';
import { createMarkLibrary } from './mark-library';

/** Builds a stored row with a server version or without one. */
function row(entryId: string, serverVersion: string | null): LocalEntry {
  return {
    entryId,
    localRevision: 3,
    entry: {
      entryId,
      catalogId: `catalog-${entryId}`,
      userTitle: '',
      comment: '',
      sources: [],
      serverVersion,
      deleted: false,
    },
  } as unknown as LocalEntry;
}

/** Creates the port over fixed rows. */
function setup() {
  const repository = { create: vi.fn(), update: vi.fn(), delete: vi.fn() };
  const library = createMarkLibrary(
    repository,
    async () => [row('local', null), row('synced', '7')],
    { load: async () => ({}) },
  );

  return { repository, library };
}

describe('mark library', () => {
  test('discards only an entry that the server does not have', async () => {
    const { repository, library } = setup();

    expect(await library.discard('synced')).toBe(false);
    expect(repository.delete).not.toHaveBeenCalled();
    expect(await library.discard('local')).toBe(true);
    expect(repository.delete).toHaveBeenCalledWith('local', 3);
  });

  test('reports an entry with a comment as annotated', async () => {
    const plain = row('plain', '7');
    const noted = row('noted', '7');
    noted.entry.comment = 'Watch with friends';
    const library = createMarkLibrary(
      { create: vi.fn(), update: vi.fn(), delete: vi.fn() },
      async () => [plain, noted],
      { load: async () => ({}) },
    );

    expect(await library.read('catalog-plain')).toMatchObject({ annotated: false });
    expect(await library.read('catalog-noted')).toMatchObject({ annotated: true });
  });

  test('does not create an entry of a title that is not loaded', async () => {
    const { repository, library } = setup();

    await expect(library.create('c', 'films' as never, {} as never)).rejects.toThrow();
    expect(repository.create).not.toHaveBeenCalled();
  });

  test('reads the entries of many titles at once and leaves titles without one out', async () => {
    const { library } = setup();
    const found = await library.readMany!(['catalog-local', 'catalog-missing']);

    expect([...found.keys()]).toEqual(['catalog-local']);
    expect(found.get('catalog-local')?.entryId).toBe('local');
  });
});
