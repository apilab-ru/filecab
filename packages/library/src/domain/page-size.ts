import {
  CARD_HEIGHT,
  GRID_GAP,
  GRID_PADDING,
  MAX_PAGE_SIZE,
  PAGE_SIZE_EXTRA_ROWS,
  ROW_FIT,
  type PageSizes,
} from '../models/page-size';

/**
 * Returns the page size options for a grid with the given columns in a result region of the given
 * height. The first option fills the region: a row counts when `ROW_FIT` of it fits. The next
 * options add one and two rows.
 */
export function pageSizeOptions(columns: number, height: number): number[] {
  const visible = Math.floor(
    (height - GRID_PADDING + GRID_GAP + CARD_HEIGHT * (1 - ROW_FIT)) / (CARD_HEIGHT + GRID_GAP),
  );
  const largest = Math.floor(MAX_PAGE_SIZE / columns) - Math.max(...PAGE_SIZE_EXTRA_ROWS);
  const rows = Math.max(1, Math.min(visible, largest));

  return PAGE_SIZE_EXTRA_ROWS.map((extra) => columns * (rows + extra));
}

/** Selects the requested size when it is an option, or else the first option. */
export function selectPageSize(options: number[], requested: number | null): PageSizes {
  return {
    options,
    size: requested !== null && options.includes(requested) ? requested : options[0]!,
  };
}

/** Reads the `size` URL parameter as a whole number, or null. */
export function readPageSize(parameters: URLSearchParams): number | null {
  const value = parameters.get('size');

  return value && /^[1-9]\d{0,2}$/.test(value) ? Number(value) : null;
}
