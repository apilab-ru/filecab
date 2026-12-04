import type { Status } from '@filecab/contracts';

/** Selects the color of a status dot. `null` is No status. */
export interface StatusDotProps {
  status: Status | null;
}
