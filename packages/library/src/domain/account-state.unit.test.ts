import { describe, expect, test } from 'vitest';
import { AccountStripState } from '../models/account-strip-state';
import { SyncAccountIssue } from '../models/sync-account-issue';
import {
  accountStripState,
  avatarLetter,
  maskEmail,
  relativeTime,
  type AccountStripInput,
} from './account-state';

const DAY = 24 * 60 * 60 * 1000;

const SIGNED_OUT: AccountStripInput = {
  signedIn: false,
  issue: null,
  known: true,
  dismissal: null,
  entries: 3,
  now: 100 * DAY,
};

describe('account strip', () => {
  test('selects the strip by the account state', () => {
    expect(accountStripState(SIGNED_OUT)).toBe(AccountStripState.SignedOut);
    expect(accountStripState({ ...SIGNED_OUT, issue: SyncAccountIssue.SyncPaused })).toBe(
      AccountStripState.Paused,
    );
    expect(
      accountStripState({
        ...SIGNED_OUT,
        signedIn: true,
        issue: SyncAccountIssue.AccountConflict,
      }),
    ).toBe(AccountStripState.Conflict);
    expect(accountStripState({ ...SIGNED_OUT, signedIn: true })).toBeNull();
    expect(accountStripState({ ...SIGNED_OUT, known: false })).toBeNull();
  });

  test('keeps a closed strip hidden until 7 days pass or the library gets 10 more entries', () => {
    const closed = { ...SIGNED_OUT, dismissal: { at: SIGNED_OUT.now, entries: 3 } };

    expect(accountStripState(closed)).toBeNull();
    expect(accountStripState({ ...closed, now: closed.now + 7 * DAY - 1, entries: 12 })).toBeNull();
    expect(accountStripState({ ...closed, now: closed.now + 7 * DAY })).toBe(
      AccountStripState.SignedOut,
    );
    expect(accountStripState({ ...closed, entries: 13 })).toBe(AccountStripState.SignedOut);
  });

  test('does not apply the dismissal to a paused library', () => {
    expect(
      accountStripState({
        ...SIGNED_OUT,
        issue: SyncAccountIssue.SyncPaused,
        dismissal: { at: SIGNED_OUT.now, entries: 3 },
      }),
    ).toBe(AccountStripState.Paused);
  });
});

test('masks the local part of an email and keeps the domain', () => {
  expect(maskEmail('viktor@gmail.com')).toBe('v•••@gmail.com');
  expect(maskEmail(null)).toBeNull();
  expect(maskEmail('@gmail.com')).toBeNull();
});

test('takes the avatar letter from the username, then from the email', () => {
  expect(avatarLetter('vik', 'anna@gmail.com')).toBe('V');
  expect(avatarLetter(null, 'anna@gmail.com')).toBe('A');
  expect(avatarLetter(null, null)).toBeNull();
});

test('formats the age of a synchronization with the largest full unit', () => {
  expect(relativeTime(0, 2 * 60 * 1000, 'en')).toMatch(/2 min/);
  expect(relativeTime(0, 3 * DAY, 'en')).toMatch(/3 days/);
  expect(relativeTime(0, 1000, 'en')).toBe('now');
});
