/** The height of a grid card. Keep it equal to the `min-height` of `.library-card`. */
export const CARD_HEIGHT = 182;

/** The gap between grid rows. Keep it equal to the gap of `.title-results`. */
export const GRID_GAP = 12;

/** The vertical padding of the grid. Keep it equal to the padding of `.title-results`. */
export const GRID_PADDING = 4;

/** The part of a row that must fit for the row to count as visible. The rest can scroll. */
export const ROW_FIT = 0.75;

/** The rows that the page size options add to the visible rows. */
export const PAGE_SIZE_EXTRA_ROWS = [0, 1, 2];

/** The largest page size. The catalog API accepts at most 50 results on a page. */
export const MAX_PAGE_SIZE = 50;

/** The visible rows before the result region is measured. */
export const UNMEASURED_ROWS = 3;

/** The window widths at which the grid has fewer columns. Keep them equal to the SCSS breakpoints. */
export const GRID_COLUMN_QUERIES = [
  { query: '(max-width: 760px)', columns: 1 },
  { query: '(max-width: 1180px)', columns: 2 },
];

/** The column count of a wide window. */
export const WIDE_GRID_COLUMNS = 3;

/** The page size options of a screen and the size that the URL selects. */
export interface PageSizes {
  options: number[];
  size: number;
}
