import { MarkDecisionKind, Status } from '@filecab/contracts';
import type {
  MarkItemOutcome,
  MarkSessionRecord,
  MarkSessionSummary,
} from './models/mark-session-state';
import { addedInSession, itemOutcome } from './item-outcome';
import { itemCatalogIds } from './subject-key';

/** Names the summary total of one item. */
type MarkSummaryTotal = Exclude<keyof MarkSessionSummary, 'rateAddedEntryIds'>;

/** Maps a private decision to its summary total. */
const MARK_SUMMARY_TOTAL_BY_DECISION: Record<MarkDecisionKind, MarkSummaryTotal> = {
  [MarkDecisionKind.Skipped]: 'notSeen',
  [MarkDecisionKind.Unsure]: 'unsure',
};

/** Statuses that count as Seen in the summary. */
const MARK_SUMMARY_SEEN_STATUSES = new Set<Status>([Status.Complete, Status.Process]);

/**
 * Returns the summary total of one item. A franchise counts once: Seen when any member is Watched
 * or Watching, then Planned, then the other statuses.
 */
function summaryTotal(outcome: MarkItemOutcome): MarkSummaryTotal {
  if (!outcome.resolved) return 'unanswered';

  if (outcome.decision) return MARK_SUMMARY_TOTAL_BY_DECISION[outcome.decision];

  const statuses = Object.values(outcome.statuses);

  if (statuses.some((status) => status !== null && MARK_SUMMARY_SEEN_STATUSES.has(status)))
    return 'seen';

  if (statuses.includes(Status.Planned)) return 'planned';

  if (statuses.length > 0) return 'otherStatuses';

  return 'unanswered';
}

/**
 * Returns the summary totals and the entries of Rate added: the entries that this session added
 * as Watched and that have no score. Each anime entry qualifies alone.
 */
export function sessionSummary(record: MarkSessionRecord): MarkSessionSummary {
  const summary: MarkSessionSummary = {
    seen: 0,
    planned: 0,
    otherStatuses: 0,
    notSeen: 0,
    unsure: 0,
    unanswered: 0,
    rateAddedEntryIds: [],
  };

  for (const item of record.items) {
    summary[summaryTotal(itemOutcome(record, item))] += 1;

    for (const catalogId of itemCatalogIds(item)) {
      const entry = record.state.entries[catalogId];

      if (
        entry?.status === Status.Complete &&
        entry.rating === 0 &&
        addedInSession(record, catalogId)
      )
        summary.rateAddedEntryIds.push(entry.entryId);
    }
  }

  return summary;
}
