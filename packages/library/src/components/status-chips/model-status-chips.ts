import type { Status } from '@filecab/contracts';

/** Selects the status of an editor draft. */
export interface StatusChipsProps {
  value: Status | null;
  disabled?: boolean;
  onChange: (status: Status | null) => void;
}
