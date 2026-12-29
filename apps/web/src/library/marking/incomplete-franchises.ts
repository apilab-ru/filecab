import { Category } from '@filecab/contracts';
import type { LocalSnapshot } from '@filecab/local-library';

/** The categories that have the franchise filter. */
const FRANCHISE_CATEGORIES = new Set<string>([Category.Anime, Category.Films]);

/**
 * The last result of the incomplete franchises of one owner, for offline use. It is private, so
 * the library deletion removes it.
 */
export const INCOMPLETE_FRANCHISES_KEY = 'filecab.incompleteFranchises';

/** Returns the stored entry IDs of the owner, or null when the device has none of this owner. */
export function storedIncompleteEntryIds(ownerId: string): string[] | null {
  try {
    const value = JSON.parse(localStorage.getItem(INCOMPLETE_FRANCHISES_KEY) ?? 'null') as {
      ownerId: string;
      entryIds: string[];
    } | null;

    return value?.ownerId === ownerId && Array.isArray(value.entryIds) ? value.entryIds : null;
  } catch {
    return null;
  }
}

/** Stores the last result of the owner. */
export function storeIncompleteEntryIds(ownerId: string, entryIds: string[]): void {
  try {
    localStorage.setItem(INCOMPLETE_FRANCHISES_KEY, JSON.stringify({ ownerId, entryIds }));
  } catch {
    // A full or blocked storage keeps the result only for this page.
  }
}

/**
 * Returns a short key of the active titles of Anime and Films. An add or a delete changes it, an
 * edit of a title does not.
 */
export function franchiseMembership(snapshot: LocalSnapshot | null): string {
  let hash = 0x811c9dc5;
  let count = 0;
  const ids = (snapshot?.rows ?? [])
    .filter(({ entry }) => !entry.deleted && FRANCHISE_CATEGORIES.has(entry.category))
    .map(({ entry }) => entry.entryId)
    .sort();

  for (const id of ids) {
    count += 1;

    for (let index = 0; index < id.length; index += 1)
      hash = Math.imul(hash ^ id.charCodeAt(index), 0x01000193) >>> 0;
  }

  return `${count}:${hash.toString(36)}`;
}
