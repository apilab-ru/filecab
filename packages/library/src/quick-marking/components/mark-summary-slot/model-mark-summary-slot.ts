import type { MarkSessionEngine } from '../../session';

/** The actions that finish a session from its summary. */
export interface MarkSummarySlotProps {
  engine: MarkSessionEngine;
  /** Opens a new session of the same filters. */
  onNextSession: () => void;
  onRateAdded: (entryIds: string[]) => void;
}
