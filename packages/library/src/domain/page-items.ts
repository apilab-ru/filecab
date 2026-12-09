/** The most page buttons that the pagination shows. */
const MAX_PAGE_ITEMS = 7;

/**
 * Lists the page buttons: page numbers, and null for an ellipsis. It shows the first page, the
 * last page and the pages near the current page, in at most seven items. See library-ui.md#page-size.
 */
export function pageItems(current: number, pages: number): (number | null)[] {
  if (pages <= MAX_PAGE_ITEMS) return Array.from({ length: pages }, (_, index) => index + 1);

  if (current <= 4) return [1, 2, 3, 4, 5, null, pages];

  if (current >= pages - 3) return [1, null, pages - 4, pages - 3, pages - 2, pages - 1, pages];

  return [1, null, current - 1, current, current + 1, null, pages];
}
