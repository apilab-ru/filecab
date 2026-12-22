import { useMatch } from 'react-router-dom';
import { CONNECT_EXTENSION_PATH } from '../home/models/home-links';
import { AutomaticSharing } from '../shared-sign-in/components/automatic-sharing/automatic-sharing';
import { ConnectExtensionPage } from '../shared-sign-in/components/connect-extension-page/connect-extension-page';
import { WebsitePages } from './website-pages/website-pages';

/** Shows the connect page, or a website page with the automatic sharing. */
export function WebsiteContent() {
  const connect = useMatch(CONNECT_EXTENSION_PATH);

  // The connect page runs its own link.
  if (connect) return <ConnectExtensionPage />;

  return (
    <>
      <AutomaticSharing />
      <WebsitePages />
    </>
  );
}
