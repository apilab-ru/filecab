import {
  titleFor,
  type CatalogRecord,
  type Locale,
  type MarkSessionItem,
} from '@filecab/contracts';
import { originalTitleOf } from '../../domain/session-views';
import { addedInSession, subjectKeyText, titleDecisionKey } from '../../session';
import type { MarkSessionRecord, MarkTitleFacts } from '../../session';
import type { MarkGroupMember } from '../../models/mark-group-member';

/** Returns the facts of the loaded members. */
export function memberFacts(
  item: MarkSessionItem,
  titles: Record<string, CatalogRecord>,
): Record<string, MarkTitleFacts> {
  return Object.fromEntries(
    item.members.flatMap(({ catalogId }) => {
      const snapshot = titles[catalogId]?.snapshot;

      return snapshot
        ? [[catalogId, { format: snapshot.format, episodeCount: snapshot.episodeCount }]]
        : [];
    }),
  );
}

/** Builds the panel rows of a franchise item from the session state and the loaded snapshots. */
export function groupMembers(
  record: MarkSessionRecord,
  item: MarkSessionItem,
  titles: Record<string, CatalogRecord>,
  failed: ReadonlySet<string>,
  locale: Locale,
  unavailableLabel: string,
): MarkGroupMember[] {
  return item.members.map((member) => {
    const snapshot = titles[member.catalogId]?.snapshot ?? null;
    const title = snapshot ? titleFor(snapshot, locale, unavailableLabel).text : unavailableLabel;
    const entry = record.state.entries[member.catalogId];

    return {
      ...member,
      title,
      originalTitle: originalTitleOf(snapshot, title),
      snapshot,
      entry: entry
        ? { status: entry.status, removable: addedInSession(record, member.catalogId) }
        : null,
      decision: record.state.decisions[subjectKeyText(titleDecisionKey(member.catalogId))] ?? null,
      failed: failed.has(member.catalogId),
    };
  });
}
