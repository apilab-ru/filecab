/**
 * Near the end of the progress bar, a pointer selects the total: in the last pixels of the bar and
 * in the extra hit area after it. A quarter of a short bar is the limit.
 */
export const END_SNAP_PX = 16;

/** After a drag, the tooltip tells that the value was saved for this time, in milliseconds. */
export const SAVED_HINT_MS = 1500;

/** Edits episode progress with steps, a number field and a draggable progress bar. */
export interface ProgressControlProps {
  /** The watched episodes, or null when the count is unknown. The control never reports null. */
  value: number | null;
  /** The episode total. Without it, the bar is empty and cannot set a value. */
  total: number | null;
  disabled?: boolean;
  /**
   * Receives each accepted value. A live control reports every typed value, for a form. Otherwise
   * a typed value is reported on Enter or when the field loses focus.
   */
  onChange: (value: number) => void;
  live?: boolean;
  /** Keeps only the number field and the total, for a narrow table cell. */
  compact?: boolean;
  /** The ID of an element that describes the number field. */
  describedBy?: string;
  className?: string;
  /** After a drag, shows "· saved" in the tooltip when the value changes to the dragged episode. */
  savedHint?: boolean;
}
