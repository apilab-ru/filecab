import {
  type Category,
  type MarkDecisionKey,
  type MarkDecisionKind,
  MarkSubjectKind,
} from '@filecab/contracts';
import type { MarkListedDecision } from '../../models/mark-page-model';
import type { MarkEntryValues, MarkSessionPorts } from '../../session';

/**
 * Returns the decisions without the titles that the library already has. Such a decision stays only
 * until the server clears it.
 */
export async function withoutLibraryTitles(
  library: MarkSessionPorts['library'],
  decisions: MarkListedDecision[],
): Promise<MarkListedDecision[]> {
  const ids = decisions
    .filter(({ subjectKind }) => subjectKind === MarkSubjectKind.Title)
    .map(({ subjectId }) => subjectId);
  const taken = library.readMany
    ? new Set((await library.readMany(ids)).keys())
    : new Set(
        (await Promise.all(ids.map((id) => library.read(id)))).flatMap((entry, index) =>
          entry ? [ids[index]!] : [],
        ),
      );

  return decisions.filter(
    ({ subjectKind, subjectId }) => subjectKind !== MarkSubjectKind.Title || !taken.has(subjectId),
  );
}

/**
 * Adds a title of a private list to the library and then clears its decision, so a failed add
 * loses nothing. A failed clear is not a failed add: the lists leave the title out, and the server
 * clears the decision when it accepts the entry. `adding` holds the titles with an add in progress: a second call for the same
 * title does nothing. An entry that the library already has stays as it is, and the result is
 * false.
 */
export async function addListedTitle(
  { library, decisions }: Pick<MarkSessionPorts, 'library' | 'decisions'>,
  adding: Set<string>,
  key: MarkDecisionKey,
  category: Category,
  values: MarkEntryValues,
): Promise<boolean> {
  const catalogId = key.subjectId;

  if (adding.has(catalogId)) return true;

  adding.add(catalogId);

  try {
    const existing = await library.read(catalogId);

    if (!existing) await library.create(catalogId, category, values);

    await decisions.write(key, null).catch(() => {});

    return existing === null;
  } finally {
    adding.delete(catalogId);
  }
}

/**
 * Changes the decision of a title of a private list. A title that the library already has gets no
 * decision: it leaves the list, its entry stays as it is, and the result is false.
 */
export async function decideListedTitle(
  { library, decisions }: Pick<MarkSessionPorts, 'library' | 'decisions'>,
  key: MarkDecisionKey,
  decision: MarkDecisionKind,
): Promise<boolean> {
  const existing = await library.read(key.subjectId);

  await decisions.write(key, existing ? null : decision);

  return existing === null;
}
