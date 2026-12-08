import { useTranslation } from 'react-i18next';
import { Button, Icon, IconName } from '@filecab/ui';
import '../../styles/library-browser-shared.scss';
import '../../styles/library-pagination.scss';
import {
  fieldDirections,
  orderFields,
  orderForField,
  parseOrder,
} from '../../domain/catalog-order';
import { SortControls } from '../sort-controls/sort-controls';
import { PageSizeSelect } from '../page-size-select/page-size-select';
import { useCatalogOrderLabels } from '../../hooks/use-catalog-order-labels';
import type { CatalogPaginationProps } from './model-catalog-pagination';

/** Renders provider-supported ordering and continuation-based catalog page navigation. */
export function CatalogPagination({
  page,
  lastPage,
  hasMore,
  loading,
  hasResult,
  sortable,
  orders,
  order,
  pageSize,
  pageSizes,
  onOrderChange,
  onPageChange,
  onPageSizeChange,
}: CatalogPaginationProps) {
  const { t } = useTranslation();
  const field = order ? parseOrder(order).field : '';
  const directions = fieldDirections(orders, field);
  const { fieldLabel, directionLabel } = useCatalogOrderLabels();

  return (
    <div className="library-browser__pagination">
      <span>
        {t('page')} {page}
        {lastPage !== undefined ? ` / ${lastPage}` : ''}
      </span>
      <PageSizeSelect
        size={pageSize}
        options={pageSizes}
        disabled={loading}
        onChange={onPageSizeChange}
      />
      {sortable && (
        <SortControls
          field={field}
          fields={[
            { value: '', label: t('catalogProviderOrder') },
            ...orderFields(orders).map((value) => ({ value, label: fieldLabel(value) })),
          ]}
          fieldPlaceholder={t('catalogProviderOrder')}
          fieldDisabled={loading || !orders.length}
          onFieldChange={(value) => onOrderChange(orderForField(orders, value, order))}
          direction={order ?? ''}
          directions={directions.map((value) => ({ value, label: directionLabel(value) }))}
          directionDisabled={loading || !field || !directions.length}
          onDirectionChange={onOrderChange}
        />
      )}
      <nav className="library-browser__pages" aria-label={t('pagination')}>
        <Button
          aria-label={t('previousPage')}
          disabled={loading || !hasResult || page === 1}
          onClick={() => onPageChange(page - 1)}
        >
          <Icon name={IconName.Previous} />
        </Button>
        <Button aria-current="page">{page}</Button>
        <Button
          aria-label={t('nextPage')}
          disabled={loading || !hasMore}
          onClick={() => onPageChange(page + 1)}
        >
          <Icon name={IconName.Next} />
        </Button>
        {lastPage !== undefined && (
          <Button onClick={() => onPageChange(lastPage)}>{t('lastPage')}</Button>
        )}
      </nav>
    </div>
  );
}
