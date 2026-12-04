import type { useCatalogSearch } from '../../hooks/use-catalog-search';

/** Supplies the catalog search state that selects the visible messages. */
export interface CatalogMessagesProps {
  search: ReturnType<typeof useCatalogSearch>;
  online: boolean;
  onRetry: () => void;
  /** Hides the empty result message when other titles are already shown. */
  hideEmpty?: boolean;
  /** Hides the matching message when the caller already names the entry. */
  hideMatching?: boolean;
  /** Hides the service error when the caller shows it in place of the results. */
  hideError?: boolean;
}

/** Describes one catalog status message and its optional action. */
export interface CatalogMessage {
  key: string;
  visible: boolean;
  text: string;
  role?: 'alert' | 'status';
  action?: { label: string; onClick: () => void };
}
