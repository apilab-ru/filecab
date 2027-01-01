import type { ReactNode } from 'react';

/** Supplies the content of the mobile header. */
export interface FullPageMobileHeaderProps {
  iconUrl: string;
  /** The title of a screen without categories. It replaces the categories. */
  title?: string;
  /** The public library heading. It is missing outside a public library. */
  heading?: ReactNode;
  /** The category buttons. */
  categories: ReactNode;
  /** The menu at the end of the category row. */
  menu?: ReactNode;
}
