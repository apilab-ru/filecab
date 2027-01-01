import type { FranchiseSelectionMarkProps } from './model-franchise-selection-mark';
import './franchise-selection-mark.scss';

/** Shows an empty, partial or full box for the selected series. The count text tells the same. */
export function FranchiseSelectionMark({ selected, total }: FranchiseSelectionMarkProps) {
  return (
    <input
      type="checkbox"
      className="franchise-selection-mark"
      ref={(input) => {
        if (input) input.indeterminate = selected > 0 && selected < total;
      }}
      checked={selected === total}
      readOnly
      tabIndex={-1}
      aria-hidden="true"
    />
  );
}
