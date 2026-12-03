import type { ReactNode } from 'react';

/** Supplies the public backend origin and persistent application layouts. */
export interface WorkspaceProviderProps {
  origin: string;
  children: ReactNode;
  /** Shows the editor over the full window. The extension popup is too small for a dialog. */
  fullScreenEditor?: boolean;
}
