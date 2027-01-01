import type { MarkNext } from '../../models/mark-next';

/** Names the part of the queue that has no more titles. */
export enum MarkExhaustedScope {
  Period = 'period',
  Category = 'category',
}

/** Configures the state of an exhausted queue. */
export interface MarkExhaustedProps {
  scope: MarkExhaustedScope;
  /** The number of marked titles that are in the library. */
  marked: number;
  /** Null when nothing follows, for example after the last period. */
  next: MarkNext | null;
  onNext: () => void;
  onOpenLibrary: () => void;
}
