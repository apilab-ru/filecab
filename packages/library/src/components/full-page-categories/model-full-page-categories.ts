import type { Category } from '@filecab/contracts';

/** Supplies the open category, the title counts and the category change. */
export interface FullPageCategoriesProps {
  category: Category;
  /** The title count of each category. Without it, the buttons show no counts. */
  counts?: Partial<Record<Category, number>>;
  onSelect: (category: Category) => void;
}
