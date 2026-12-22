import type { ReactNode } from 'react';
import { LibraryMode } from '../../models/library-mode';

/** The popup tabs, in order. */
export const POPUP_MODES = [LibraryMode.Page, LibraryMode.Search] as const;

/** A popup tab. */
export type PopupMode = (typeof POPUP_MODES)[number];

/** Supplies the popup header state and actions. The layout does not read or change the URL. */
export interface PopupLayoutProps {
  /** The open screen: Page or Search. */
  mode: LibraryMode;
  iconUrl?: string;
  /** The full page that the external link opens. Without it, the link is hidden. */
  fullPageUrl?: string;
  onModeChange: (mode: PopupMode) => void;
  /** The account control at the end of the header. */
  account?: ReactNode;
  /** Shows only the brand in the header, as the first-run view needs. */
  brandOnly?: boolean;
  /** @deprecated The popup has no Settings screen. Remove when the website preview drops it. */
  onSettings?: () => void;
  /** @deprecated See `onSettings`. */
  onBack?: () => void;
  children: ReactNode;
}
