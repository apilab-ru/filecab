import type { Category } from '@filecab/contracts';
import type { PageReadResult } from '../../models/page-read';

/** Supplies the page reader, the title and the route actions to the Page tab view. */
export interface PageCaptureViewProps {
  /** Reads the page after a user action. */
  read: () => Promise<PageReadResult>;
  /** Searches the catalog and opens page references. The home page preview turns it off. */
  catalog?: boolean;
  /** The category of the route, used when the page gives none. */
  routeCategory?: Category;
  /** The title text. Page and Search share it. */
  title: string;
  onTitleChange: (title: string) => void;
  /** Receives the category of the read page and the page title to show, or null to keep the title. */
  onRead: (category: Category, title: string | null) => void;
  onCategoryChange: (category: Category) => void;
}

export const PAGE_RESULTS_SIZE = 5;
