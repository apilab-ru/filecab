import { Category, MarkDecisionKind, MarkSubjectKind, Status } from '@filecab/contracts';
import { expect, test } from 'vitest';
import type { MarkCardData } from '../mark-card/model-mark-card';
import { markCardChoice } from './mark-card-choice';
import { MarkCardChoice } from './model-mark-card-row';

/** Builds a card with the given outcome fields. */
function card(fields: Partial<MarkCardData['outcome']>, subjectKind = MarkSubjectKind.Title) {
  return {
    key: 'title:1',
    subjectKind,
    category: Category.Anime,
    snapshot: null,
    year: 1999,
    seriesCount: null,
    pending: false,
    outcome: {
      resolved: true,
      decision: null,
      statuses: {},
      external: false,
      failed: false,
      ...fields,
    },
  } satisfies MarkCardData;
}

test('checks the menu choice of the library status or the private decision', () => {
  expect(markCardChoice(card({ statuses: { '1': Status.Process } }))).toBe(MarkCardChoice.Watching);
  expect(markCardChoice(card({ statuses: { '1': Status.Planned } }))).toBe(
    MarkCardChoice.WantToWatch,
  );
  expect(markCardChoice(card({ decision: MarkDecisionKind.Unsure }))).toBe(MarkCardChoice.Unsure);
  expect(markCardChoice(card({ statuses: { '1': Status.Complete } }))).toBe(MarkCardChoice.Seen);
  expect(markCardChoice(card({ statuses: { '1': Status.Drop } }))).toBe(MarkCardChoice.Dropped);
  expect(markCardChoice(card({ statuses: { '1': Status.Hide } }))).toBeNull();
});

test('checks only the group decision of a franchise, not the statuses of its members', () => {
  const group = MarkSubjectKind.Franchise;

  expect(markCardChoice(card({ statuses: { '1': Status.Complete } }, group))).toBeNull();
  expect(markCardChoice(card({ decision: MarkDecisionKind.Skipped }, group))).toBe(
    MarkCardChoice.NotSeen,
  );
});
