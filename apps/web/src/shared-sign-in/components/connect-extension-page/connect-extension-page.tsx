import './connect-extension-page.scss';

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { WebsitePingReply } from '@filecab/contracts';
import { FILECAB_ICON_URL } from '@filecab/ui';
import { AccountChip } from '../../../account/components/account-chip/account-chip';
import { currentAccount, login } from '../../../auth/session';
import { CONNECT_EXTENSION_PATH } from '../../../home/models/home-links';
import { selectConnectState } from '../../connect-state';
import { pingExtension } from '../../extension-client';
import { withSharingLock } from '../../automatic-sharing';
import { linkExtension } from '../../extension-link';
import { parseLinkFragment, removeLinkFragment } from '../../link-fragment';
import { ConnectState, LinkOutcome } from '../../models/sharing';
import { ConnectCard } from '../connect-card/connect-card';

/** Links the extension to the website account without a user action. */
export function ConnectExtensionPage() {
  const account = useQuery({
    queryKey: ['account'],
    queryFn: ({ signal }) => currentAccount(signal),
  });
  const [fragment] = useState(() => parseLinkFragment(location.hash));
  // The attempt of the address is for one link only. Retry asks for a new attempt.
  const attempt = useRef(fragment);
  const linking = useRef(false);
  const [ping, setPing] = useState<WebsitePingReply | null | undefined>(undefined);
  const [outcome, setOutcome] = useState<LinkOutcome | null>(null);
  const ownerId = account.data?.ownerId ?? null;

  useEffect(removeLinkFragment, []);

  useEffect(() => {
    if (account.isPending) return;

    let active = true;

    void pingExtension(account.data === undefined ? undefined : !!account.data).then((reply) => {
      if (active) setPing(reply);
    });

    return () => {
      active = false;
    };
  }, [account.isPending, ownerId]);

  const state = selectConnectState({
    checking: account.isPending || ping === undefined,
    sessionFailed: account.isError && account.data === undefined,
    installed: !!ping,
    extensionSignedIn: !!ping?.signedIn,
    websiteSignedIn: !!account.data,
    outcome,
  });

  useEffect(() => {
    if (state !== ConnectState.Connecting || linking.current) return;

    linking.current = true;
    const opened = attempt.current;
    attempt.current = null;

    // The lock keeps other tabs from replacing the attempt. An attempt that another tab replaced
    // before the lock is retried one time with a new attempt.
    void withSharingLock(async () => {
      const result = await linkExtension(opened);

      return result === LinkOutcome.Expired && opened ? linkExtension() : result;
    }).then((result) => {
      linking.current = false;
      setOutcome(result);
    });
  }, [state]);

  const retry = () => {
    setOutcome(null);

    if (account.isError) void account.refetch();
  };

  return (
    <div className="connect-extension-page">
      <header className="connect-extension-page__header">
        <Link className="connect-extension-page__brand" to="/">
          <img src={FILECAB_ICON_URL} alt="" width="26" height="30" />
          Filecab
        </Link>
        {account.data && <AccountChip email={account.data.email} />}
      </header>
      <main className="connect-extension-page__main">
        <ConnectCard
          state={state}
          email={account.data?.email ?? null}
          onContinue={() => void login(CONNECT_EXTENSION_PATH)}
          onRetry={retry}
        />
      </main>
    </div>
  );
}
