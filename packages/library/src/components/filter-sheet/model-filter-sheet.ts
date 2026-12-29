import type { ReactNode } from 'react';

/** Configures the dialog shell of a filter panel: its sections, Reset and the apply button. */
export interface FilterSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  onReset: () => void;
  applyLabel: string;
  onApply: () => void;
  /** The name of the panel. The default is "Filters & sort". */
  title?: string;
}
