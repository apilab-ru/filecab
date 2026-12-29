import type { Status } from '@filecab/contracts';
import type { TFunction } from 'i18next';
import type { MarkGridItem } from '../../models/mark-grid-item';
import { MARK_DECISION_LABEL_KEYS } from '../../models/mark-labels';

/** Selects the badge of one tile. */
export interface MarkTileBadgeProps {
  id: string;
  item: MarkGridItem;
}

/** The text and the color of a tile badge. */
export interface MarkTileBadgeData {
  text: string;
  /** The status that colors the badge, or null for the neutral color. */
  tone: Status | null;
}

/**
 * Returns the badge of a tile: the series count of a franchise with entries, the library status
 * or the private decision. An unanswered item has no badge.
 */
export function tileBadge(
  { group, catalogId, series, outcome }: MarkGridItem,
  t: TFunction,
): MarkTileBadgeData | null {
  if (group && Object.keys(outcome.statuses).length > 0) {
    if (!series) return null;

    const counts = { selected: series.selected, count: series.total };

    return { text: t('quickMarkingGridSeriesCount', counts), tone: null };
  }

  if (!group && catalogId in outcome.statuses) {
    const status = outcome.statuses[catalogId];

    return { text: status ? t(status) : t('No status'), tone: status ?? null };
  }

  return outcome.decision
    ? { text: t(MARK_DECISION_LABEL_KEYS[outcome.decision]), tone: null }
    : null;
}
