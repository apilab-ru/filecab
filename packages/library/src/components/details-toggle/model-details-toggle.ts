import type { Ref } from 'react';

/** Supplies the state and the action of a card Details button. */
export interface DetailsToggleProps {
  open: boolean;
  /** The ID of the details element while it is open. */
  controls: string;
  onToggle: () => void;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}
