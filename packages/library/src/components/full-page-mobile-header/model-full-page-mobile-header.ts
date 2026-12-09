import type { ReactNode } from 'react';

/** Supplies the content of the mobile header. */
export interface FullPageMobileHeaderProps {
  iconUrl: string;
  /** Shows the Settings title instead of the categories. */
  settings: boolean;
  /** The public library heading. It is missing outside a public library. */
  heading?: ReactNode;
  /** The category buttons. */
  categories: ReactNode;
}
