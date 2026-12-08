import type { ReactNode } from 'react';
import { LibraryMode } from '../../models/library-mode';

/** The popup tabs, in order. */
export const POPUP_MODES = [LibraryMode.Page, LibraryMode.Search] as const;

/** A popup tab. */
export type PopupMode = (typeof POPUP_MODES)[number];

/** Supplies the popup header state and actions. The layout does not read or change the URL. */
export interface PopupLayoutProps {
  /** The open screen: Page, Search or Settings. */
  mode: LibraryMode;
  iconUrl?: string;
  /** The full page that the external link opens. Without it, the link is hidden. */
  fullPageUrl?: string;
  onModeChange: (mode: PopupMode) => void;
  onSettings: () => void;
  onBack: () => void;
  children: ReactNode;
}
