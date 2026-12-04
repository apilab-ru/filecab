import { useTranslation } from 'react-i18next';
import { genreLabelFor } from '@filecab/contracts';
import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import { SortDirection } from '../../models/sort-direction';
import { SORT_FIELDS } from '../library-browser-pagination/model-library-browser-pagination';
import { ResultsSummary } from '../results-summary/results-summary';
import type { LibrarySummaryProps } from './model-library-summary';

/**
 * Shows the number of matches, the included and excluded statuses and genres, and the sort of the
 * mobile library.
 */
export function LibrarySummary({
  total,
  filters,
  genres,
  sort,
  order,
  onOpenFilters,
}: LibrarySummaryProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const genre = (genreId: string) => {
    const found = genres.find((item) => item.genreId === genreId);

    return found ? genreLabelFor(found, locale).text : genreId;
  };
  const excluded = (value: string) => t('excludedValue', { value });
  const labels = [
    t('titleTotal', { count: total }),
    [
      ...filters.includedStatuses.map((status) => t(status)),
      ...filters.excludedStatuses.map((status) => excluded(t(status))),
      ...filters.includedGenres.map(genre),
      ...filters.excludedGenres.map((genreId) => excluded(genre(genreId))),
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
