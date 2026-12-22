import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  currentAccount: vi.fn(),
  requestWebsiteCode: vi.fn(),
  websiteBindingOwner: vi.fn(),
  signInBlocked: vi.fn(),
  clearSignInBlock: vi.fn(),
  cancelQueries: vi.fn(),
  fetchQuery: vi.fn(),
}));

vi.mock('../auth/session', () => ({
  API_ORIGIN: 'https://api.example',
  currentAccount: mocks.currentAccount,
  queryClient: { cancelQueries: mocks.cancelQueries, fetchQuery: mocks.fetchQuery },
}));
vi.mock('./extension-client', () => ({ requestWebsiteCode: mocks.requestWebsiteCode }));
vi.mock('./website-binding', () => ({ websiteBindingOwner: mocks.websiteBindingOwner }));
vi.mock('./sign-in-block', () => ({
  signInBlocked: mocks.signInBlocked,
  clearSignInBlock: mocks.clearSignInBlock,
}));

import { linkWebsite } from './website-link';

beforeEach(() => {
  vi.resetAllMocks();
  mocks.currentAccount.mockResolvedValue(null);
  mocks.requestWebsiteCode.mockResolvedValue({ ok: true, code: 'code' });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 200 })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test('exchanges the code for the bound account and reloads the account', async () => {
  mocks.websiteBindingOwner.mockResolvedValue('bound-owner');
  expect(await linkWebsite(true)).toBe(true);
  const [url, init] = vi.mocked(fetch).mock.calls[0]!;
  expect(url).toBe('https://api.example/api/v1/auth/website/exchange');
  expect(JSON.parse(String(init!.body))).toMatchObject({
    code: 'code',
    expectedOwnerId: 'bound-owner',
  });
  expect(mocks.clearSignInBlock).toHaveBeenCalled();
  expect(mocks.fetchQuery).toHaveBeenCalled();
});

test('a refused exchange keeps the website signed out', async () => {
  vi.mocked(fetch).mockResolvedValue(new Response('{}', { status: 409 }));
  expect(await linkWebsite(true)).toBe(false);
  expect(mocks.clearSignInBlock).not.toHaveBeenCalled();
  expect(mocks.fetchQuery).not.toHaveBeenCalled();
});

test('does not exchange when a sign-out set the block during an automatic link', async () => {
  mocks.signInBlocked.mockReturnValue(true);
  expect(await linkWebsite(true)).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
});

test('does not link a website that is already signed in', async () => {
  mocks.currentAccount.mockResolvedValue({ ownerId: 'owner' });
  expect(await linkWebsite(true)).toBe(true);
  expect(mocks.requestWebsiteCode).not.toHaveBeenCalled();
});
