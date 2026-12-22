import { AccountStripState } from '../models/account-strip-state';
import type { StripDismissal } from '../models/strip-dismissal';
import { SyncAccountIssue } from '../models/sync-account-issue';

/** A closed signed-out strip returns after this time. */
const DISMISSAL_MS = 7 * 24 * 60 * 60 * 1000;

/** A closed signed-out strip returns after the library grows by this many entries. */
const DISMISSAL_NEW_ENTRIES = 10;

/** The units of a relative time, from the largest to the smallest, with their length. */
const TIME_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['day', 24 * 60 * 60 * 1000],
  ['hour', 60 * 60 * 1000],
  ['minute', 60 * 1000],
];

/** Hides the local part of an email except its first character. Returns null without an email. */
export function maskEmail(email: string | null): string | null {
  const at = email?.lastIndexOf('@') ?? -1;

  if (!email || at < 1) return null;

  return `${Array.from(email)[0]}•••${email.slice(at)}`;
}

/** Returns the avatar letter of the username, or of the email, or null without both. */
export function avatarLetter(username: string | null, email: string | null): string | null {
  const [letter] = Array.from(username || email || '');

  return letter?.toLocaleUpperCase() ?? null;
}

/** Formats a past time relative to now, for example "2 min ago". */
export function relativeTime(time: number, now: number, locale: string): string {
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' });
  const age = Math.max(0, now - time);
  const unit = TIME_UNITS.find(([, length]) => age >= length);

  if (!unit) return format.format(0, 'second');

  return format.format(-Math.floor(age / unit[1]), unit[0]);
}

/** Tells whether a closed signed-out strip must stay hidden. */
export function stripDismissed(
  dismissal: StripDismissal | null,
  entries: number,
  now: number,
): boolean {
  return (
    !!dismissal &&
    now - dismissal.at < DISMISSAL_MS &&
    entries - dismissal.entries < DISMISSAL_NEW_ENTRIES
  );
}

/** The facts that select the account strip. */
export interface AccountStripInput {
  signedIn: boolean;
  issue: SyncAccountIssue | null;
  /** The device library, its binding and the saved dismissal were read. */
  known: boolean;
  dismissal: StripDismissal | null;
  entries: number;
  now: number;
}

/** Selects the account strip to show, or null for none. */
export function accountStripState({
  signedIn,
  issue,
  known,
  dismissal,
  entries,
  now,
}: AccountStripInput): AccountStripState | null {
  if (signedIn)
    return issue === SyncAccountIssue.AccountConflict ? AccountStripState.Conflict : null;

  if (issue === SyncAccountIssue.SyncPaused) return AccountStripState.Paused;

  if (!known || issue || stripDismissed(dismissal, entries, now)) return null;

  return AccountStripState.SignedOut;
}
