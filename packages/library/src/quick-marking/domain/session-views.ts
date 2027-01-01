import {
  MarkSubjectKind,
  titleFor,
  type CatalogRecord,
  type Locale,
  type MarkSessionItem,
  type Snapshot,
} from '@filecab/contracts';
import type { MarkCardData } from '../components/mark-card/model-mark-card';
import type { MarkGridItem } from '../models/mark-grid-item';
import { memberFacts } from '../components/mark-group/mark-group-members';
import {
  addedInSession,
  franchiseSeriesCount,
  itemOutcome,
  MarkOperationKind,
  itemDecisionKey,
  subjectKeyText,
  MarkChangeKind,
  type MarkSessionEngine,
  type MarkSessionRecord,
} from '../session';

/** Returns a title of the snapshot that differs from the shown one, or null. */
export function originalTitleOf(snapshot: Snapshot | null, shown: string): string | null {
  return Object.values(snapshot?.titles ?? {}).find((title) => title !== shown) ?? null;
}

/** Returns the accessible name of an item: the title and the year. */
export function markCardName(title: string, year: number | null): string {
  return year === null ? title : `${title} (${year})`;
}

/** Returns the series count of a franchise item, or null for a title. */
function seriesCountOf(
  record: MarkSessionRecord,
  item: MarkSessionItem,
  titles: Record<string, CatalogRecord>,
) {
  return item.subjectKind === MarkSubjectKind.Franchise
    ? franchiseSeriesCount(record, item, memberFacts(item, titles))
    : null;
}

/** Tells whether the entry or the item decision comes from this session, so a clear restores it. */
export function markedInSession(record: MarkSessionRecord, item: MarkSessionItem): boolean {
  const { decision } = itemOutcome(record, item);
  const decisionKey = subjectKeyText(itemDecisionKey(item));
  const decisionChange = record.undo
    .flatMap((operation) => operation.changes)
    .reverse()
    .find(
      (change) => change.kind === MarkChangeKind.Decision && subjectKeyText(change) === decisionKey,
    );

  return (
    addedInSession(record, item.catalogId) ||
    (decision !== null && decisionChange?.after === decision)
  );
}

/** Builds the Grid tile of a session item. */
export function gridItem(
  engine: MarkSessionEngine,
  item: MarkSessionItem,
  titles: Record<string, CatalogRecord>,
  locale: Locale,
  unavailableLabel: string,
): MarkGridItem {
  const record = engine.snapshot;
  const snapshot = titles[item.catalogId]?.snapshot;
  const selected = seriesCountOf(record, item, titles);

  return {
    key: item.key,
    catalogId: item.catalogId,
    snapshot,
    title: snapshot ? titleFor(snapshot, locale, unavailableLabel).text : unavailableLabel,
    year: item.year,
    group: item.subjectKind === MarkSubjectKind.Franchise,
    series: selected,
    outcome: itemOutcome(record, item),
    markedHere: markedInSession(record, item),
    pending: engine.isPending(item.key),
  };
}

/** Builds the Cards row of a session item. */
export function cardData(
  engine: MarkSessionEngine,
  item: MarkSessionItem,
  titles: Record<string, CatalogRecord>,
): MarkCardData {
  const record = engine.snapshot;

  return {
    key: item.key,
    subjectKind: item.subjectKind,
    category: record.category,
    snapshot: titles[item.catalogId]?.snapshot ?? null,
    year: item.year,
    seriesCount: seriesCountOf(record, item, titles),
    outcome: itemOutcome(record, item),
    pending: engine.isPending(item.key),
  };
}

/** Returns the bulk skip that the next Undo reverses, or null when the latest action is another one. */
export function latestSkip(record: MarkSessionRecord): { firstKey: string; count: number } | null {
  const latest = record.undo.at(-1);
  const firstKey = latest?.itemKeys[0];

  if (latest?.kind !== MarkOperationKind.Skip || firstKey === undefined) return null;

  return { firstKey, count: latest.itemKeys.length };
}
