import type { MarkView } from '../../models/mark-page-model';

/** The current view and the change of it. */
export interface MarkViewSwitchProps {
  view: MarkView;
  onChange: (view: MarkView) => void;
}
