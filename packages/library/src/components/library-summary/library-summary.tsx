import { SortDirection } from '@filecab/contracts';
import { useTranslation } from 'react-i18next';
import { useGenreLabel } from '../../hooks/use-genre-label';
import { SORT_FIELDS } from '../library-browser-pagination/model-library-browser-pagination';
import { LIBRARY_VALUE_FILTER_SECTIONS } from '../../models/library-filters';
import { ResultsSummary } from '../results-summary/results-summary';
import type { LibrarySummaryProps } from './model-library-summary';

/**
 * Shows the number of matches, the included and excluded statuses and genres, and the sort of the
 * mobile library.
 */
export function LibrarySummary({
  total,
  filters,
  sort,
  order,
  onOpenFilters,
}: LibrarySummaryProps) {
  const { t } = useTranslation();
  const genre = useGenreLabel();
  const excluded = (value: string) => t('excludedValue', { value });
  const labels = [
    t('titleTotal', { count: total }),
    [
      ...filters.includedStatuses.map((status) => t(status)),
      ...filters.excludedStatuses.map((status) => excluded(t(status))),
      ...filters.includedGenres.map(genre),
      ...filters.excludedGenres.map((key) => excluded(genre(key))),
      ...(filters.unrated ? [t('unrated')] : []),
      ...LIBRARY_VALUE_FILTER_SECTIONS.filter(({ field, value }) => filters[field] === value).map(
        ({ chip }) => t(chip),
      ),
    ].join(', '),
  ];
  const field = SORT_FIELDS.find(({ value }) => value === sort)!;

  return (
    <ResultsSummary
      text={labels.filter(Boolean).join(' · ')}
      sort={`${t(field.label)} ${order === SortDirection.Asc ? '↑' : '↓'}`}
      onOpenFilters={onOpenFilters}
    />
  );
}
