import type { CatalogRecord } from '@filecab/contracts';
import type { MarkView } from '../../models/mark-page-model';
import type { MarkSessionEngine } from '../../session';

/** One open session and the view that shows it. */
export interface MarkSessionScreenProps {
  engine: MarkSessionEngine;
  titles: Record<string, CatalogRecord>;
  view: MarkView;
  /** True when the session follows a finished one, so its first item takes the focus. */
  continued: boolean;
  /** Opens a new session of the same filters. */
  onNextSession: () => void;
}
