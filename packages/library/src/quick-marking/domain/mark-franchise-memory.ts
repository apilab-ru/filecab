import { MarkSubjectKind, type MarkSessionItem } from '@filecab/contracts';

/**
 * The lead title of each franchise that a session showed, by franchise key. A private decision of
 * a franchise holds only the key, so the private lists need this for the artwork. The library
 * deletion removes it.
 */
export const MARK_FRANCHISES_KEY = 'filecab.markFranchises';

/** The lead title of one franchise. */
export interface MarkFranchiseLead {
  catalogId: string;
  year: number | null;
}

/** Returns the stored franchise leads. Missing or damaged data gives none. */
export function storedFranchises(): Record<string, MarkFranchiseLead> {
  try {
    const value: unknown = JSON.parse(
      globalThis.localStorage?.getItem(MARK_FRANCHISES_KEY) ?? '{}',
    );

    return (value ?? {}) as Record<string, MarkFranchiseLead>;
  } catch {
    return {};
  }
}

/** Keeps the leads of the franchises of a session. */
export function rememberFranchises(items: MarkSessionItem[]): void {
  const franchises = items.filter((item) => item.subjectKind === MarkSubjectKind.Franchise);

  if (!franchises.length) return;

  const stored = storedFranchises();

  for (const { subjectId, catalogId, year } of franchises) stored[subjectId] = { catalogId, year };

  try {
    globalThis.localStorage?.setItem(MARK_FRANCHISES_KEY, JSON.stringify(stored));
  } catch {
    // A full or blocked storage leaves the lists without the artwork.
  }
}
