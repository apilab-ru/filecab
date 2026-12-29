import {
  MarkSubjectKind,
  titleFor,
  type CatalogRecord,
  type Locale,
  type MarkSessionItem,
  type Snapshot,
  Status,
} from '@filecab/contracts';
import type { MarkCardData } from '../components/mark-card/model-mark-card';
import type { MarkGridItem } from '../models/mark-grid-item';
import { memberFacts } from '../components/mark-group/mark-group-members';
import {
  addedInSession,
  franchiseSeriesCount,
  itemOutcome,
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
    markedHere: addedInSession(record, item.catalogId),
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

/** Returns how many of the Seen items are Watching: no member is Watched. */
export function watchingCount(record: MarkSessionRecord): number {
  return record.items.filter((item) => {
    const statuses = Object.values(itemOutcome(record, item).statuses);

    return statuses.includes(Status.Process) && !statuses.includes(Status.Complete);
  }).length;
}
