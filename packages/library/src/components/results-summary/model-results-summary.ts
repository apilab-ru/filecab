/** Describes the results and their sort above the mobile list. */
export interface ResultsSummaryProps {
  /** The number of matches and the active filters. */
  text: string;
  /** The sort field and the order arrow. Without it, the sort is hidden. */
  sort?: string;
  onOpenFilters: () => void;
}
