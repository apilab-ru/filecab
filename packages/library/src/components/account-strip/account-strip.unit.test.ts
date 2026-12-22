import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { Locale } from '@filecab/contracts';
import { expect, test } from 'vitest';
import { createI18n } from '../../i18n/create-i18n';
import { AccountStripState } from '../../models/account-strip-state';
import { AccountStrip } from './account-strip';

/** Renders a strip as static English markup. */
function render(state: AccountStripState, email: string | null): string {
  const nothing = () => {};

  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n: createI18n(Locale.En) },
      createElement(AccountStrip, {
        state,
        email,
        busy: false,
        onSignIn: nothing,
        onClose: nothing,
        onSwitch: nothing,
        onMerge: nothing,
      }),
    ),
  );
}

test('offers the actions of each state', () => {
  const signedOut = render(AccountStripState.SignedOut, null);
  expect(signedOut).toContain('Your library is saved only on this device.');
  expect(signedOut).toContain('Sign in');
  expect(signedOut).toContain('aria-label="Close"');

  const paused = render(AccountStripState.Paused, 'v•••@gmail.com');
  expect(paused).toContain('This library belongs to v•••@gmail.com.');
  expect(paused).toContain('Sign in');
  expect(paused).not.toContain('aria-label="Close"');

  const conflict = render(AccountStripState.Conflict, null);
  expect(conflict).toContain('This library belongs to another account.');
  expect(conflict).toContain('Switch library');
  expect(conflict).toContain('Merge data');
  expect(conflict).not.toContain('Sign in');
});
