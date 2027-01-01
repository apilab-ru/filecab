import {
  Format,
  type MarkSessionItem,
  type MarkSessionMember,
  ReleaseState,
} from '@filecab/contracts';
import type { MarkTitleFacts } from './models/mark-session-ports';
import type { MarkSessionRecord } from './models/mark-session-state';
import { subjectKeyText, titleDecisionKey } from './subject-key';

/** Names the member groups of the franchise panel. */
export enum MarkMemberSection {
  Series = 'series',
  Films = 'films',
  /** OVAs, ONAs, specials, the other formats and an unknown format. */
  Specials = 'specials',
}

/** Maps a snapshot format to its panel group. Other formats go to OVAs and specials. */
const MARK_MEMBER_SECTION_BY_FORMAT: Partial<Record<Format, MarkMemberSection>> = {
  [Format.Tv]: MarkMemberSection.Series,
  [Format.Movie]: MarkMemberSection.Films,
};

/** Returns the panel group of a member by the format of its snapshot. */
export function memberSection(facts: MarkTitleFacts | undefined): MarkMemberSection {
  return (
    (facts?.format && MARK_MEMBER_SECTION_BY_FORMAT[facts.format]) ?? MarkMemberSection.Specials
  );
}

/** Returns true for an eligible released series of a franchise. */
function releasedSeries(member: MarkSessionMember, facts: Record<string, MarkTitleFacts>): boolean {
  return (
    member.eligible &&
    member.releaseState !== ReleaseState.Announced &&
    memberSection(facts[member.catalogId]) === MarkMemberSection.Series
  );
}

/**
 * Returns the members of Seen all series: the eligible released series without an entry and
 * without an individual decision. It never includes announced works, films, OVAs or specials.
 */
export function seenAllSeriesIds(
  record: MarkSessionRecord,
  item: MarkSessionItem,
  facts: Record<string, MarkTitleFacts>,
): string[] {
  return item.members
    .filter((member) => releasedSeries(member, facts))
    .filter((member) => !record.state.entries[member.catalogId])
    .filter((member) => !record.state.decisions[subjectKeyText(titleDecisionKey(member.catalogId))])
    .map((member) => member.catalogId);
}

/**
 * Returns the member of Want to watch on a group: the first released series without an entry and
 * without an individual decision, or null.
 */
export function wantToWatchMemberId(
  record: MarkSessionRecord,
  item: MarkSessionItem,
  facts: Record<string, MarkTitleFacts>,
): string | null {
  return seenAllSeriesIds(record, item, facts)[0] ?? null;
}

/** Returns the series count of the group label, for example 2 of 4 series. */
export function franchiseSeriesCount(
  record: MarkSessionRecord,
  item: MarkSessionItem,
  facts: Record<string, MarkTitleFacts>,
): { selected: number; total: number } {
  const series = item.members.filter(
    (member) => memberSection(facts[member.catalogId]) === MarkMemberSection.Series,
  );

  return {
    selected: series.filter((member) => record.state.entries[member.catalogId]).length,
    total: series.length,
  };
}
