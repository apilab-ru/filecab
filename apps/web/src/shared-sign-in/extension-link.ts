import { SharedSignInCode, type LinkAttemptReply, type LinkCodeResponse } from '@filecab/contracts';
import { API_ORIGIN, currentAccount } from '../auth/session';
import { requestLinkAttempt, sendLinkCode } from './extension-client';
import { EXTENSION_ID } from './models/extension';
import { LinkOutcome } from './models/sharing';

/** The reply codes that have their own result. Every other code is a failure. */
const CODE_OUTCOMES: Partial<Record<SharedSignInCode, LinkOutcome>> = {
  [SharedSignInCode.AlreadySignedIn]: LinkOutcome.AlreadyConnected,
  [SharedSignInCode.AccountMismatch]: LinkOutcome.NotConnected,
  [SharedSignInCode.SignInBlocked]: LinkOutcome.NotConnected,
  [SharedSignInCode.AttemptExpired]: LinkOutcome.Expired,
};

/** Gives the extension a session for the account of the website session. */
export async function linkExtension(opened?: LinkAttemptReply | null): Promise<LinkOutcome> {
  try {
    const attempt = opened ?? (await requestLinkAttempt());

    if (!attempt) return LinkOutcome.Failed;

    if ('code' in attempt) return CODE_OUTCOMES[attempt.code] ?? LinkOutcome.Failed;

    // This refreshes an expired access cookie before the approval.
    if (!(await currentAccount())) return LinkOutcome.Failed;

    const response = await fetch(`${API_ORIGIN}/api/v1/auth/extension/link`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Filecab-Request': '1' },
      body: JSON.stringify({ extensionId: EXTENSION_ID, ...attempt }),
    });

    if (!response.ok) return LinkOutcome.Failed;

    const { code } = (await response.json()) as LinkCodeResponse;
    const reply = await sendLinkCode(attempt.attempt, code);

    if (!reply) return LinkOutcome.Failed;

    if (reply.ok) return LinkOutcome.Connected;

    return CODE_OUTCOMES[reply.code] ?? LinkOutcome.Failed;
  } catch {
    return LinkOutcome.Failed;
  }
}
