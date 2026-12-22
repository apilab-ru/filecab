import type { ReactNode } from 'react';

/** Supplies popup assets, links, and the persistent data adapter. */
export interface PopupProps {
  fullPageUrl?: string;
  iconUrl?: string;
  /** The host of the website, named in the first-run view. */
  websiteHost?: string;
  /** The Page tab. The platform supplies it, because it reads the page. */
  page: ReactNode;
  children?: ReactNode;
}
