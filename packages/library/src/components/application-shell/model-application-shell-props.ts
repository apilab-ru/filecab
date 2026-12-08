import type { ReactNode } from 'react';
import type { PreferenceStorage } from '../../models/interface-preferences';
import type { RouterMode } from '../../models/router-mode';
import type { Theme } from '../../models/theme';

/** Configures shared providers and routing around an entry point's chosen layout. */
export interface ApplicationShellProps {
  storage: PreferenceStorage;
  iconsBaseUrl?: string;
  /** The website uses path routes. Extension pages use hash routes. */
  routerMode: RouterMode;
  /** Uses this theme instead of the theme setting. The extension popup follows the active page. */
  theme?: Theme;
  children: ReactNode;
}
