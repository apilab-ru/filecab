import { MARK_FRANCHISES_KEY } from '@filecab/library/quick-marking';
import { INCOMPLETE_FRANCHISES_KEY } from './marking/incomplete-franchises';
import { MARK_TITLES_KEY } from './marking/mark-catalog';

/**
 * The local storage keys that hold data of the library owner. The library deletion removes them
 * with the local database. Add each new owner-scoped key here.
 */
const OWNER_STORAGE_KEYS = [INCOMPLETE_FRANCHISES_KEY, MARK_FRANCHISES_KEY, MARK_TITLES_KEY];

/** Removes the owner data of the local storage. */
export function clearOwnerStorage(): void {
  for (const key of OWNER_STORAGE_KEYS) localStorage.removeItem(key);
}
