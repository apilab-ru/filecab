import type { BrowserFilter } from '../browser-filters/model-browser-filters';

/** Edits a draft of the provider filters and the order of a catalog search. */
export interface CatalogFilterPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The provider filters. A filter without options takes a typed value, such as a year. */
  filters: BrowserFilter[];
  /** The provider orders, such as `year-desc`. Empty when the provider does not sort. */
  orders: string[];
  order?: string;
  /** Receives the filter values by key and the order. An empty value clears it. */
  onApply: (values: Record<string, string>, order: string) => void;
}
