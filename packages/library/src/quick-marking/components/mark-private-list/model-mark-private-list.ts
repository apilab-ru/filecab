import type { Category, MarkDecisionKind } from '@filecab/contracts';
import type { ReactNode } from 'react';
import type { MarkPrivateListItem } from '../mark-private-tile/model-mark-private-tile';

/** Configures the Skipped or the Don't remember list of one category. */
export interface MarkPrivateListProps {
  kind: MarkDecisionKind;
  category: Category;
  /** The items, newest decision first. */
  items: MarkPrivateListItem[];
  /** The category control, between the heading and the list. */
  categoryControl?: ReactNode;
  onBack: () => void;
  onDetails: (key: string) => void;
  onRestore: (key: string) => void;
}
