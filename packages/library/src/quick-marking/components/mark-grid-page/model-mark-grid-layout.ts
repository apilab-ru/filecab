/** Tells the columns of the Grid and the number of items of one batch. */
export interface MarkGridLayout {
  columns: number;
  size: number;
}

/** The mobile Grid shows four posters in two columns. */
export const MARK_GRID_MOBILE_LAYOUT: MarkGridLayout = { columns: 2, size: 4 };

/** The approximate room of the desktop layout around and in the Grid, in CSS pixels. */
const DESKTOP_ROOM = {
  /** The sidebar and the page margins. */
  aside: 260,
  /** The category tabs, the filters, the progress and the batch bar. */
  chrome: 290,
  column: 184,
  row: 310,
};

/** Returns as many complete columns and rows as fit the window. */
export function markGridLayout(mobile: boolean, width: number, height: number): MarkGridLayout {
  if (mobile) return MARK_GRID_MOBILE_LAYOUT;

  const columns = Math.max(2, Math.floor((width - DESKTOP_ROOM.aside) / DESKTOP_ROOM.column));
  const rows = Math.max(1, Math.floor((height - DESKTOP_ROOM.chrome) / DESKTOP_ROOM.row));

  return { columns, size: columns * rows };
}
