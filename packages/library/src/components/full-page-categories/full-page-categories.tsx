import { useTranslation } from 'react-i18next';
import { Category } from '@filecab/contracts';
import { Button } from '@filecab/ui';
import type { FullPageCategoriesProps } from './model-full-page-categories';
import './full-page-categories.scss';

const CATEGORIES = Object.values(Category);

/**
 * Shows a button for each category, with its title count when known. The buttons go directly into
 * the category bar of the layout.
 */
export function FullPageCategories({ category, counts, onSelect }: FullPageCategoriesProps) {
  const { t } = useTranslation();

  return CATEGORIES.map((nextCategory) => {
    const count = counts?.[nextCategory];

    return (
      <Button
        key={nextCategory}
        aria-current={category === nextCategory ? 'page' : undefined}
        onClick={() => onSelect(nextCategory)}
      >
        {t(nextCategory)}
        {count !== undefined && <span className="full-page-categories__count">{count}</span>}
      </Button>
    );
  });
}
