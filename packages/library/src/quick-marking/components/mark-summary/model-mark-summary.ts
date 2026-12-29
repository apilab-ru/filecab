import type { Category } from '@filecab/contracts';
import type { MarkSessionSummary } from '../../session';
import type { MarkNext } from '../../models/mark-next';

/** Supplies the totals of a finished session and the choices after it. */
export interface MarkSummaryProps {
  category: Category;
  /** The localized name of the period. */
  periodLabel: string;
  answered: number;
  total: number;
  /** Totals from `sessionSummary`. */
  summary: MarkSessionSummary;
  /** How many of the Seen items are Watching. */
  watching: number;
  /** True when the queue has no further session for these filters. */
  exhausted: boolean;
  /** Null when nothing follows, for example after the last period. */
  next: MarkNext | null;
  onRateAdded: (entryIds: string[]) => void;
  onNext: () => void;
  onOpenLibrary: () => void;
  onDone: () => void;
}
