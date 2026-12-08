import './library-page.scss';

import type { ReactNode } from 'react';
import { LibraryPageActiveContext } from '../../models/library-page-context';

/** Renders the active library browsing page. */
export function LibraryPage({ children, hidden }: { children: ReactNode; hidden: boolean }) {
  return (
    <div className="library-page" hidden={hidden}>
      <LibraryPageActiveContext.Provider value={!hidden}>
        {children}
      </LibraryPageActiveContext.Provider>
    </div>
  );
}
