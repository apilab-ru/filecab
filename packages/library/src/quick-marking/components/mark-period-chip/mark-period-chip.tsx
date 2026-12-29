import type { MarkPeriodChipProps } from './model-mark-period-chip';
import '../../../components/filter-sheet/filter-sheet.scss';

/** Shows one period chip with the shared filter chip style. */
export function MarkPeriodChip({ label, pressed, onSelect }: MarkPeriodChipProps) {
  return (
    <button type="button" className="filter-sheet__chip" aria-pressed={pressed} onClick={onSelect}>
      {label}
    </button>
  );
}
