import { type MarkDecisionKey, type MarkSessionItem, MarkSubjectKind } from '@filecab/contracts';

/** Returns the decision key of a catalog title, also of a franchise member. */
export function titleDecisionKey(catalogId: string): MarkDecisionKey {
  return { subjectKind: MarkSubjectKind.Title, subjectId: catalogId };
}

/** Returns the decision key of an item: the title or the group. */
export function itemDecisionKey(item: MarkSessionItem): MarkDecisionKey {
  return { subjectKind: item.subjectKind, subjectId: item.subjectId };
}

/** Returns the text form of a decision key, for example `title:<catalogId>`. */
export function subjectKeyText(key: MarkDecisionKey): string {
  return `${key.subjectKind}:${key.subjectId}`;
}

/** Returns the catalog IDs of the library entries that an item can have. */
export function itemCatalogIds(item: MarkSessionItem): string[] {
  return item.subjectKind === MarkSubjectKind.Franchise
    ? item.members.map((member) => member.catalogId)
    : [item.catalogId];
}
