import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { Locale } from '@filecab/contracts';
import { expect, test } from 'vitest';
import { createI18n } from '../../i18n/create-i18n';
import { SyncDisplayStatus } from '../../models/sync-display-status';
import { AccountMenuPanel } from './account-menu-panel';
import type { AccountMenuPanelProps } from './model-account-menu-panel';

const PROPS: AccountMenuPanelProps = {
  id: 'menu',
  username: 'vik',
  email: 'vik@gmail.com',
  sync: { status: SyncDisplayStatus.Idle, lastSuccess: 0, locale: 'en', now: 120_000 },
  publicLibraryUrl: 'https://filecab.example/u/vik',
  busy: false,
  onSignOut: () => {},
  onSelect: () => {},
};

/** Renders the menu content as static English markup. */
function render(props: Partial<AccountMenuPanelProps>): string {
  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n: createI18n(Locale.En) },
      createElement(AccountMenuPanel, { ...PROPS, ...props }),
    ),
  );
}

test('offers My public library only for an account with a username', () => {
  expect(render({})).toContain('My public library');
  expect(render({ username: null, publicLibraryUrl: null })).not.toContain('My public library');
});

test('names the account by what it has and reports the synchronization', () => {
  expect(render({})).toContain('Synced 2 min');
  expect(render({ username: null, email: null, publicLibraryUrl: null })).toContain('Signed in');
  expect(
    render({ sync: { ...PROPS.sync, status: SyncDisplayStatus.Error, lastSuccess: null } }),
  ).toContain('Sync error');
});
