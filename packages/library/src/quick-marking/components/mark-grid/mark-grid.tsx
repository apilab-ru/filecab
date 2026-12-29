import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { MarkPosterTile } from '../mark-poster-tile/mark-poster-tile';
import type { MarkGridProps } from './model-mark-grid';
import './mark-grid.scss';

/** Shows the poster tiles of one batch in a fixed number of columns. */
export function MarkGrid({ items, columns, ...actions }: MarkGridProps) {
  const { t } = useTranslation();

  return (
    <ul
      className="mark-grid"
      aria-label={t('quickMarkingGridTitles')}
      style={{ '--mark-grid-columns': columns } as CSSProperties}
    >
      {items.map((item) => (
        <MarkPosterTile key={item.key} item={item} {...actions} />
      ))}
    </ul>
  );
}
