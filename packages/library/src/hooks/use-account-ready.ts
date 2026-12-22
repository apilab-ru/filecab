import { useState } from 'react';
import { useAuth } from './use-auth';

/** Tells whether the first account state was read. Until then, a missing account is unknown. */
export function useAccountReady(): boolean {
  const { busy, account } = useAuth();
  const [ready, setReady] = useState(false);

  if (!ready && (!busy || account)) setReady(true);

  return ready;
}
