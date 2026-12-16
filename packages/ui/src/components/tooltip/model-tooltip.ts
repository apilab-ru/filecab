import type { ReactElement, ReactNode } from 'react';

/** Supplies the focusable trigger and the text shown by the tooltip. */
export interface TooltipProps {
  trigger: ReactElement;
  children: ReactNode;
}
