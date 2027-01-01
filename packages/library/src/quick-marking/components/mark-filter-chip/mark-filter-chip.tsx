import type { MarkFilterChipProps } from './model-mark-filter-chip';
import '../../../components/filter-sheet/filter-sheet.scss';

/** Shows one filter choice with the shared filter chip style. */
export function MarkFilterChip({ label, pressed, onSelect }: MarkFilterChipProps) {
  return (
    <button
      type="button"
      className="filter-sheet__chip"
      aria-label={label}
      aria-pressed={pressed}
      onClick={onSelect}
    >
      {label}
    </button>
  );
}
