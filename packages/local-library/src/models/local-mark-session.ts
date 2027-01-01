import type { Category, MarkPeriod, MarkSessionItem } from '@filecab/contracts';

/**
 * Stores one unfinished quick marking session for each filter combination. Device only, no
 * synchronization. A finished session is deleted.
 */
export interface LocalMarkSession {
  /** The filter combination: category, period, genre and country. */
  key: string;
  category: Category;
  period: MarkPeriod;
  genre: string | null;
  country: string | null;
  /** The frozen items in their order. */
  items: MarkSessionItem[];
  exhausted: boolean;
  /** Keys of the resolved items, each once. */
  processedKeys: string[];
  /** Reversible operations, the latest last. The session engine owns their shape. */
  undo: object[];
  /** Other state of the session engine, for example the current batch. The engine owns the shape. */
  state: object;
  /** Epoch milliseconds. */
  createdAt: number;
  updatedAt: number;
}
