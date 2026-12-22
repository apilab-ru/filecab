import type { AccountInfo } from '@filecab/contracts';
import { redirectingToLogin } from '../auth/session';
import { pingExtension } from './extension-client';
import { linkExtension } from './extension-link';
import { extensionStatus } from './extension-status';
import { SharingAction } from './models/sharing';
import { selectSharingAction } from './sharing-rules';
import { signInBlocked } from './sign-in-block';
import { linkWebsite } from './website-link';

/** Runs one sharing at a time across tabs. */
const SHARING_LOCK = 'filecab-shared-sign-in';

/** Runs a task while no other tab of this website shares a sign-in. */
export async function withSharingLock<T>(task: () => Promise<T>): Promise<T> {
  if (!navigator.locks) return task();

  return navigator.locks.request(SHARING_LOCK, task);
}

/** Pings the extension and runs the link that the sharing rules permit. */
async function share(account: AccountInfo | null | undefined): Promise<void> {
  const signedIn = account === undefined ? undefined : !!account;
  const reply = await pingExtension(signedIn);
  const action =
    signedIn === undefined
      ? SharingAction.None
      : selectSharingAction({
          websiteSignedIn: signedIn,
          extensionSignedIn: reply ? reply.signedIn : null,
          websiteBlocked: signInBlocked(),
        });

  extensionStatus.set({
    installed: !!reply,
    offerSignIn: action === SharingAction.OfferExtensionSignIn,
  });

  if (action === SharingAction.ExtensionLink) await linkExtension();

  if (action === SharingAction.WebsiteLink) await linkWebsite(true);
}

/**
 * Shares the sign-in after a session check, without any message. Pass undefined when the check
 * failed: then the website only pings. A failure leaves both sessions unchanged.
 */
export async function shareSignIn(account: AccountInfo | null | undefined): Promise<void> {
  if (redirectingToLogin()) return;

  try {
    await withSharingLock(() => share(account));
  } catch {
    // The next page load or account change tries again.
  }
}
