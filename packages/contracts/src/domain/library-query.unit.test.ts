import { describe, expect, it } from 'vitest';
import { Status } from '../models/status';
import { EMPTY_LIBRARY_FILTERS } from '../models/library-query';
import { Locale } from '../models/locale';
import {
  LIBRARY_QUERY_CASES,
  LIBRARY_QUERY_DEFAULTS,
  LIBRARY_QUERY_ENTRIES,
} from '../testing/library-query-cases';
import { filterLibraryEntries, queryLibrary } from './library-query';

describe('library query', () => {
  it.each(LIBRARY_QUERY_CASES)('$name', ({ query, expected, page }) => {
    const result = queryLibrary(LIBRARY_QUERY_ENTRIES, { ...LIBRARY_QUERY_DEFAULTS, ...query });

    expect(result.entries.map((entry) => entry.userTitle)).toEqual(expected);

    if (page) expect({ total: result.total, page: result.page, pages: result.pages }).toEqual(page);
  });

  it('keeps hidden entries out unless Hidden is included', () => {
    const [first, ...rest] = LIBRARY_QUERY_ENTRIES;
    const entries = [{ ...first!, status: Status.Hide }, ...rest];
    const titles = (includedStatuses: Status[]) =>
      filterLibraryEntries(
        entries,
        '',
        { ...EMPTY_LIBRARY_FILTERS, includedStatuses },
        Locale.En,
      ).map((entry) => entry.userTitle);

    expect(titles([])).not.toContain(first!.userTitle);
    expect(titles([Status.Hide])).toEqual([first!.userTitle]);
  });

  it('searches comments but not descriptions', () => {
    const [first] = LIBRARY_QUERY_ENTRIES;
    const entry = {
      ...first!,
      comment: 'Rewatch with friends',
      snapshot: { ...first!.snapshot, descriptions: { en: 'A story about pirates' } },
    };
    const search = (query: string) =>
      filterLibraryEntries([entry], query, EMPTY_LIBRARY_FILTERS, Locale.En).length;

    expect(search('friends')).toBe(1);
    expect(search('pirates')).toBe(0);
  });
});
