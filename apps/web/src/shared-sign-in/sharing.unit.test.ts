import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { selectConnectState, type ConnectInput } from './connect-state';
import { createLinkAttempt } from './link-attempt';
import { parseLinkFragment, removeLinkFragment } from './link-fragment';
import { ConnectState, LinkOutcome, SharingAction } from './models/sharing';
import { selectSharingAction } from './sharing-rules';
import { clearSignInBlock, setSignInBlock, signInBlocked } from './sign-in-block';

const value = 'a'.repeat(43);

afterEach(() => {
  vi.unstubAllGlobals();
});

test.each([
  ['website signed in, extension signed out', true, false, false, SharingAction.ExtensionLink],
  ['website blocked does not stop the extension link', true, false, true, 'extension-link'],
  ['website signed out, extension signed in', false, true, false, SharingAction.WebsiteLink],
  ['website signed out after a manual sign-out', false, true, true, 'offer-extension-sign-in'],
  ['both signed in', true, true, false, SharingAction.None],
  ['both signed out', false, false, false, SharingAction.None],
  ['no extension, website signed in', true, null, false, SharingAction.None],
  ['no extension, website signed out', false, null, false, SharingAction.None],
])('sharing rules: %s', (_name, websiteSignedIn, extensionSignedIn, websiteBlocked, action) => {
  expect(selectSharingAction({ websiteSignedIn, extensionSignedIn, websiteBlocked })).toBe(action);
});

const input: ConnectInput = {
  checking: false,
  sessionFailed: false,
  installed: true,
  extensionSignedIn: false,
  websiteSignedIn: true,
  outcome: null,
};

test.each<[string, Partial<ConnectInput>, ConnectState]>([
  ['a pending check', { checking: true }, ConnectState.Checking],
  ['a failed ping', { installed: false }, ConnectState.NoExtension],
  ['a signed-in extension', { extensionSignedIn: true }, ConnectState.AlreadyConnected],
  ['a signed-out website', { websiteSignedIn: false }, ConnectState.SignedOut],
  ['a signed-in website', {}, ConnectState.Connecting],
  ['a failed session check', { sessionFailed: true }, ConnectState.Failed],
  ['a completed link', { outcome: LinkOutcome.Connected }, ConnectState.Connected],
  ['already-signed-in', { outcome: LinkOutcome.AlreadyConnected }, ConnectState.AlreadyConnected],
  ['a refused link', { outcome: LinkOutcome.NotConnected }, ConnectState.NotConnected],
  ['an expired attempt', { outcome: LinkOutcome.Expired }, ConnectState.Expired],
  ['another failure', { outcome: LinkOutcome.Failed }, ConnectState.Failed],
])('connect page shows the state for %s', (_name, change, state) => {
  expect(selectConnectState({ ...input, ...change })).toBe(state);
});

test('reads a complete link fragment only', () => {
  expect(parseLinkFragment(`#attempt=${value}&challenge=${value}`)).toEqual({
    attempt: value,
    challenge: value,
  });
  expect(parseLinkFragment(`#attempt=${value}`)).toBeNull();
  expect(parseLinkFragment(`#attempt=short&challenge=${value}`)).toBeNull();
  expect(parseLinkFragment('')).toBeNull();
});

test('removes the fragment and keeps the history state', () => {
  const replaceState = vi.fn();
  vi.stubGlobal('history', { state: { key: 'entry' }, replaceState });
  vi.stubGlobal('location', { hash: '#attempt=x', pathname: '/connect-extension', search: '' });
  removeLinkFragment();
  expect(replaceState).toHaveBeenCalledWith({ key: 'entry' }, '', '/connect-extension');
});

test('creates fresh 43-character values with an S256 challenge', async () => {
  const first = await createLinkAttempt();
  const second = await createLinkAttempt();

  for (const item of Object.values(first)) expect(item).toMatch(/^[A-Za-z0-9_-]{43}$/);

  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(first.verifier));
  expect(first.challenge).toBe(Buffer.from(digest).toString('base64url'));
  expect(second.verifier).not.toBe(first.verifier);
  expect(second.attempt).not.toBe(first.attempt);
});

describe('website sign-out block', () => {
  beforeEach(() => {
    const items = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, item: string) => items.set(key, item),
      removeItem: (key: string) => items.delete(key),
    });
  });

  test('stays until a sign-in removes it', () => {
    expect(signInBlocked()).toBe(false);
    setSignInBlock();
    expect(signInBlocked()).toBe(true);
    clearSignInBlock();
    expect(signInBlocked()).toBe(false);
  });

  test('a failed sign-out restores the earlier state', () => {
    setSignInBlock()();
    expect(signInBlocked()).toBe(false);
    setSignInBlock();
    setSignInBlock()();
    expect(signInBlocked()).toBe(true);
  });
});
