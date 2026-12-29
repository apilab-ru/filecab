import { useState } from 'react';
import { useMobileLayout } from '../../../hooks/use-mobile-layout';
import { markGridLayout, type MarkGridLayout } from './model-mark-grid-layout';

/**
 * Returns the columns and the batch size of the Grid. They stay the same during the interaction,
 * so the page boundaries do not move. Only a change between mobile and desktop measures again.
 */
export function useMarkGridLayout(): MarkGridLayout {
  const mobile = useMobileLayout();
  const [measured, setMeasured] = useState(() => ({
    mobile,
    layout: markGridLayout(mobile, window.innerWidth, window.innerHeight),
  }));

  if (measured.mobile !== mobile) {
    setMeasured({ mobile, layout: markGridLayout(mobile, window.innerWidth, window.innerHeight) });
  }

  return measured.layout;
}
