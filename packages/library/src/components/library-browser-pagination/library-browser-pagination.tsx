import { SortDirection } from '@filecab/contracts';
import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import { useTranslation } from 'react-i18next';
import '../../styles/library-browser-shared.scss';
import '../../styles/library-pagination.scss';

import { Button, Icon, IconName } from '@filecab/ui';
import { SortControls } from '../sort-controls/sort-controls';
import { SORT_ORDER_LABELS } from '../library-browser/model-library-browser';
import { PageSizeSelect } from '../page-size-select/page-size-select';
import { pageItems } from '../../domain/page-items';
import {
  SORT_FIELDS,
  type LibraryBrowserPaginationProps,
} from './model-library-browser-pagination';

/** Renders result counts, sort controls and page navigation. */
export function LibraryBrowserPagination({
  pending,
  total,
  start,
  current,
  pages,
  pageSize,
  pageSizes,
  sort,
  order,
  onSortChange,
  onOrderChange,
  onPageChange,
  onPageSizeChange,
}: LibraryBrowserPaginationProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const numberFormat = new Intl.NumberFormat(locale);

  return (
    <div className="library-browser__pagination">
      <span>
        {total
          ? `${numberFormat.format(start + 1)}–${numberFormat.format(Math.min(start + pageSize, total))}`
          : '0'}{' '}
        {t('of')} {numberFormat.format(total)}
      </span>
      <PageSizeSelect size={pageSize} options={pageSizes} onChange={onPageSizeChange} />
      <SortControls
        field={sort}
        fields={SORT_FIELDS.map(({ value, label }) => ({ value, label: t(label) }))}
        fieldPlaceholder={t('sortBy')}
        onFieldChange={onSortChange}
        direction={order}
        directions={[
          { value: SortDirection.Asc, label: t(SORT_ORDER_LABELS[sort].ascending) },
          { value: SortDirection.Desc, label: t(SORT_ORDER_LABELS[sort].descending) },
        ]}
        onDirectionChange={onOrderChange}
      />
      <nav className="library-browser__pages" aria-label={t('pagination')}>
        <Button
          aria-label={t('previousPage')}
          disabled={pending || current === 1}
          onClick={() => onPageChange(current - 1)}
        >
          <Icon name={IconName.Previous} />
        </Button>
        {pageItems(current, pages).map((number, index) =>
          number === null ? (
            <span key={`gap-${index}`} className="library-browser__page-gap" aria-hidden="true">
              …
            </span>
          ) : (
            <Button
              key={number}
              disabled={pending}
              aria-current={number === current ? 'page' : undefined}
              onClick={() => onPageChange(number)}
            >
              {number}
            </Button>
          ),
        )}
        <Button
          aria-label={t('nextPage')}
          disabled={pending || current === pages}
          onClick={() => onPageChange(current + 1)}
        >
          <Icon name={IconName.Next} />
        </Button>
      </nav>
    </div>
  );
}
