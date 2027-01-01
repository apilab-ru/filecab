import type { CatalogRecord } from '@filecab/contracts';
import type { MarkSessionEngine, MarkSessionRecord } from '../../session';

/** Connects the group panel to the session. */
export interface MarkGroupProps {
  engine: MarkSessionEngine;
  record: MarkSessionRecord;
  titles: Record<string, CatalogRecord>;
  /** The open franchise item, or null when the panel is closed. */
  itemKey: string | null;
  onClose: () => void;
}
