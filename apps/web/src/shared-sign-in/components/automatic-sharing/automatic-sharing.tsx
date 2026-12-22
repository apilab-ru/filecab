import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { currentAccount } from '../../../auth/session';
import { shareSignIn } from '../../automatic-sharing';

/** Runs the automatic sharing after the session check and after each sign-in and sign-out. */
export function AutomaticSharing() {
  const account = useQuery({
    queryKey: ['account'],
    queryFn: ({ signal }) => currentAccount(signal),
  });
  const failed = account.isError && account.data === undefined;
  const ownerId = account.data?.ownerId ?? null;

  useEffect(() => {
    if (account.isPending) return;

    void shareSignIn(failed ? undefined : account.data);
  }, [account.isPending, failed, ownerId]);

  return null;
}
