import {
  LibraryFranchiseFilter,
  LibraryProgressFilter,
  type LibraryFilters,
} from '@filecab/contracts';
import type { MessageKey } from './message-key';

/** Extends the shared query filters with the local rating filter. */
export interface LibraryViewFilters extends LibraryFilters {
  unrated?: true;
}

/** Selects whether a status or genre chip includes, excludes or does not use its value. */
export enum ChipFilterState {
  None = 'none',
  Included = 'included',
  Excluded = 'excluded',
}

/** The progress and franchise sections of the filter panel. Each section has one chip. */
export const LIBRARY_VALUE_FILTER_SECTIONS = [
  {
    field: 'progress',
    value: LibraryProgressFilter.Unknown,
    caption: 'libraryFilterProgress',
    chip: 'libraryFilterProgressUnknown',
    help: 'libraryFilterProgressHelp',
  },
  {
    field: 'franchise',
    value: LibraryFranchiseFilter.Incomplete,
    caption: 'libraryFilterFranchises',
    chip: 'libraryFilterFranchiseIncomplete',
    help: 'libraryFilterFranchiseHelp',
  },
] as const satisfies readonly {
  field: 'progress' | 'franchise';
  value: string;
  caption: MessageKey;
  chip: MessageKey;
  help: MessageKey;
}[];
