import type { LinkAttemptReply } from '@filecab/contracts';

const VALUE = /^[A-Za-z0-9_-]{43}$/;

/** Reads the link attempt of the connect page address. */
export function parseLinkFragment(hash: string): LinkAttemptReply | null {
  const parameters = new URLSearchParams(hash.slice(1));
  const attempt = parameters.get('attempt') ?? '';
  const challenge = parameters.get('challenge') ?? '';

  return VALUE.test(attempt) && VALUE.test(challenge) ? { attempt, challenge } : null;
}

/** Removes the fragment from the address and from the history entry. */
export function removeLinkFragment(): void {
  if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
}
