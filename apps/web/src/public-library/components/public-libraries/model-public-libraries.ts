import { PublicLibrarySort } from '@filecab/contracts';
import type { MessageKey } from '@filecab/library';

/** The label of each order, in the order of the Sort list. */
export const SORT_LABELS = {
  [PublicLibrarySort.Updated]: 'publicLibrariesSortUpdated',
  [PublicLibrarySort.Titles]: 'publicLibrariesSortTitles',
  [PublicLibrarySort.Username]: 'publicLibrariesSortUsername',
} as const satisfies Record<PublicLibrarySort, MessageKey>;

/** The longest username. The server rejects a longer search. */
export const SEARCH_MAX_LENGTH = 32;

/** The number of skeleton cards while the first page loads. */
export const SKELETON_COUNT = 9;
