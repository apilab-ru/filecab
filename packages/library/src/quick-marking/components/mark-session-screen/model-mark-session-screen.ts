import type { CatalogRecord } from '@filecab/contracts';
import type { MarkView } from '../../models/mark-page-model';
import type { MarkSessionEngine } from '../../session';

/** One open session and the view that shows it. */
export interface MarkSessionScreenProps {
  engine: MarkSessionEngine;
  titles: Record<string, CatalogRecord>;
  view: MarkView;
  onNextSession: () => void;
  onRateAdded: (entryIds: string[]) => void;
}
