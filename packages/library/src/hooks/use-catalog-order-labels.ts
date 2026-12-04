import { useTranslation } from 'react-i18next';
import { parseOrder } from '../domain/catalog-order';
import { SortDirection } from '../models/sort-direction';
import {
  DEFAULT_DIRECTION_LABELS,
  DIRECTION_LABELS,
  SORT_FIELD_LABELS,
} from '../components/catalog-pagination/model-catalog-pagination';

/** Labels catalog sort fields and directions, with provider field names as a fallback. */
export function useCatalogOrderLabels() {
  const { t } = useTranslation();

  /** Labels a sort field. An empty field is the provider order. */
  const fieldLabel = (value: string) => {
    if (!value) return t('catalogProviderOrder');

    if (value in SORT_FIELD_LABELS)
      return t(SORT_FIELD_LABELS[value as keyof typeof SORT_FIELD_LABELS]);

    return value === 'id' ? 'ID' : value;
  };

  /** Labels an order with field-specific wording when it exists. */
  const directionLabel = (order: string) => {
    const { field, direction = SortDirection.Asc } = parseOrder(order);
    const labels =
      field in DIRECTION_LABELS
        ? DIRECTION_LABELS[field as keyof typeof DIRECTION_LABELS]
        : DEFAULT_DIRECTION_LABELS;

    return t(labels[direction]);
  };

  return { fieldLabel, directionLabel };
}
