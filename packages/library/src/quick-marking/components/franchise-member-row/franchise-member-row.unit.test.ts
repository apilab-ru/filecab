import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { Locale, MarkDecisionKind, ReleaseState, Status } from '@filecab/contracts';
import { expect, test } from 'vitest';
import { createI18n } from '../../../i18n/create-i18n';
import type { MarkGroupMember } from '../../models/mark-group-member';
import { FranchiseMemberRow } from './franchise-member-row';

/** Renders the row of a released member with the given state as static English markup. */
function render(state: Partial<MarkGroupMember>): string {
  const nothing = () => {};
  const member: MarkGroupMember = {
    catalogId: 'naruto',
    title: 'Naruto',
    originalTitle: null,
    snapshot: null,
    releaseState: ReleaseState.Complete,
    year: 2002,
    eligible: true,
    entry: null,
    decision: null,
    failed: false,
    ...state,
  };

  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n: createI18n(Locale.En) },
      createElement(FranchiseMemberRow, {
        member,
        focused: false,
        onOpen: nothing,
        onToggle: nothing,
        onDecide: nothing,
        onRestore: nothing,
        onRetry: nothing,
      }),
    ),
  );
}

/** Returns the checkbox tag of the row markup. */
function checkbox(markup: string): string {
  return markup.match(/<input[^>]*>/)?.[0] ?? '';
}

test('lets the owner mark a released member only', () => {
  expect(checkbox(render({}))).not.toContain('disabled');

  const announced = render({ releaseState: ReleaseState.Announced, eligible: false });
  expect(checkbox(announced)).toContain('disabled');
  expect(announced).toContain('Not released yet');
});

test('selects a library member and protects an entry from before the session', () => {
  const added = render({ entry: { status: Status.Complete, removable: true } });
  expect(added).toContain('Watched');
  expect(checkbox(added)).toContain('checked');
  expect(checkbox(added)).not.toContain('disabled');

  const earlier = render({ entry: { status: Status.Planned, removable: false } });
  expect(earlier).toContain('Planned');
  expect(checkbox(earlier)).toContain('disabled');
});

test('offers Not seen only for a released member without an entry and a decision', () => {
  const notSeen = 'aria-label="Not seen: Naruto (2002)"';

  expect(render({})).toContain(notSeen);
  expect(render({ releaseState: ReleaseState.Airing })).toContain(notSeen);
  expect(render({ failed: true })).toContain(notSeen);
  expect(render({ releaseState: ReleaseState.Announced })).not.toContain(notSeen);
  expect(render({ releaseState: null, year: 9999 })).not.toContain('Not seen');
  expect(render({ decision: MarkDecisionKind.Skipped })).not.toContain(notSeen);
  expect(render({ decision: MarkDecisionKind.Unsure })).not.toContain(notSeen);
  expect(render({ entry: { status: Status.Complete, removable: true } })).not.toContain(notSeen);
});

test('offers Restore for a decision and Retry for a failed write', () => {
  const skipped = render({ decision: MarkDecisionKind.Skipped });
  expect(skipped).toContain('Not seen');
  expect(skipped).toContain('aria-label="Restore Naruto"');

  const failed = render({ failed: true });
  expect(failed).toContain('Not saved');
  expect(failed).toContain('Retry');
});
