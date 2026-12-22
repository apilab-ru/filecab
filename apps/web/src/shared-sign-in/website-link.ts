import type { WebsiteExchangeRequest } from '@filecab/contracts';
import { API_ORIGIN, currentAccount, queryClient } from '../auth/session';
import { requestWebsiteCode } from './extension-client';
import { extensionStatus } from './extension-status';
import { createLinkAttempt } from './link-attempt';
import { clearSignInBlock, signInBlocked } from './sign-in-block';
import { websiteBindingOwner } from './website-binding';

/** Shows the account of the new session, as after a Google login. */
async function reloadAccount(): Promise<void> {
  await queryClient.cancelQueries({ queryKey: ['account'] });
  await queryClient.fetchQuery({
    queryKey: ['account'],
    queryFn: ({ signal }) => currentAccount(signal),
    staleTime: 0,
  });
}

/**
 * Gives the website a session for the account of the extension session. An automatic link obeys
 * the manual sign-out block. Returns false when the website stays signed out.
 */
export async function linkWebsite(automatic: boolean): Promise<boolean> {
  // Another tab can have signed in since the caller checked the session.
  if (await currentAccount()) {
    await reloadAccount();

    return true;
  }

  const expectedOwnerId = await websiteBindingOwner();
  const { attempt, verifier, challenge } = await createLinkAttempt();
  const reply = await requestWebsiteCode(attempt, challenge);

  if (!reply?.ok || (automatic && signInBlocked())) return false;

  const body: WebsiteExchangeRequest = {
    code: reply.code,
    attempt,
    verifier,
    ...(expectedOwnerId ? { expectedOwnerId } : {}),
  };
  const response = await fetch(`${API_ORIGIN}/api/v1/auth/website/exchange`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-Filecab-Request': '1' },
    body: JSON.stringify(body),
  });

  if (!response.ok) return false;

  clearSignInBlock();
  extensionStatus.set({ installed: true, offerSignIn: false });
  await reloadAccount();

  return true;
}

/** Signs in with the extension account after the user asks for it. This removes the block. */
export async function signInWithExtension(): Promise<void> {
  clearSignInBlock();

  if (!(await linkWebsite(false))) throw new Error('Sign in with the extension account failed');
}
