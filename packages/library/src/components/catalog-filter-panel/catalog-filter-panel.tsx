import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  fieldDirections,
  orderFields,
  orderForField,
  parseOrder,
} from '../../domain/catalog-order';
import { useCatalogOrderLabels } from '../../hooks/use-catalog-order-labels';
import { FilterSheet } from '../filter-sheet/filter-sheet';
import type { CatalogFilterPanelProps } from './model-catalog-filter-panel';

/**
 * Edits the provider filters and the order of the catalog in the shared filter sheet. A filter
 * with options shows one chip for each option. A second tap on a selected chip clears it.
 */
export function CatalogFilterPanel({
  open,
  onOpenChange,
  filters,
  orders,
  order,
  onApply,
}: CatalogFilterPanelProps) {
  const { t } = useTranslation();
  const { fieldLabel, directionLabel } = useCatalogOrderLabels();
  const [values, setValues] = useState(() =>
    Object.fromEntries(filters.map(({ key, value }) => [key, value ?? ''])),
  );
  const [draftOrder, setDraftOrder] = useState(order ?? '');
  const field = draftOrder ? parseOrder(draftOrder).field : '';
  const directions = fieldDirections(orders, field);
  const change = (key: string, value: string) => setValues({ ...values, [key]: value });

  return (
    <FilterSheet
      open={open}
      onOpenChange={onOpenChange}
      onReset={() => setValues(Object.fromEntries(filters.map(({ key }) => [key, ''])))}
      applyLabel={t('showResults')}
      onApply={() => onApply(values, draftOrder)}
    >
      {filters.map((filter) => (
        <section className="filter-sheet__section" key={filter.key}>
          <h3 className="filter-sheet__caption">{filter.label}</h3>
          {filter.options ? (
            <div className="filter-sheet__chips" role="group" aria-label={filter.label}>
              {filter.options
                .filter((option) => option.value)
                .map((option) => {
                  const selected = values[filter.key] === option.value;

                  return (
                    <button
                      key={option.value}
                      type="button"
                      className="filter-sheet__chip"
                      aria-pressed={selected}
                      disabled={filter.disabled}
                      onClick={() => change(filter.key, selected ? '' : option.value!)}
                    >
                      {option.label}
                    </button>
                  );
                })}
            </div>
          ) : (
            <input
              className="filter-sheet__input"
              aria-label={filter.label}
              placeholder={filter.label}
              inputMode="numeric"
              disabled={filter.disabled}
              value={values[filter.key]}
              onChange={(event) => change(filter.key, event.target.value.replace(/\D/g, ''))}
            />
          )}
        </section>
      ))}
      {orders.length > 0 && (
        <section className="filter-sheet__section">
          <h3 className="filter-sheet__caption">{t('sortBy')}</h3>
          <div className="filter-sheet__chips" role="group" aria-label={t('sortBy')}>
            {['', ...orderFields(orders)].map((value) => (
              <button
                key={value}
                type="button"
                className="filter-sheet__chip"
                aria-pressed={field === value}
                onClick={() => setDraftOrder(orderForField(orders, value, draftOrder))}
              >
                {fieldLabel(value)}
              </button>
            ))}
          </div>
          {directions.length > 0 && (
            <div className="filter-sheet__order" role="group" aria-label={t('order')}>
              {directions.map((value) => (
                <button
                  key={value}
                  type="button"
                  className="filter-sheet__order-option"
                  aria-pressed={draftOrder === value}
                  onClick={() => setDraftOrder(value)}
                >
                  {directionLabel(value)}
                </button>
              ))}
            </div>
          )}
        </section>
      )}
    </FilterSheet>
  );
}
