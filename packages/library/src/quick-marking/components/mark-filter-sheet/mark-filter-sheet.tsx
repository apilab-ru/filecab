import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Category, MarkDecisionKind, MarkPeriodPreset, type MarkPeriod } from '@filecab/contracts';
import { Select } from '@filecab/ui';
import { FilterSheet } from '../../../components/filter-sheet/filter-sheet';
import { currentGenres, loadGenres, subscribeGenres } from '../../../domain/genre-list';
import { useGenreLabel } from '../../../hooks/use-genre-label';
import { useInterfacePreferences } from '../../../hooks/use-interface-preferences';
import { useWorkspace } from '../../../hooks/use-workspace';
import { countryName, MARK_COUNTRIES } from '../../domain/mark-countries';
import { MARK_DECADES, periodDecade } from '../../domain/mark-route';
import { MarkFilterChip } from '../mark-filter-chip/mark-filter-chip';
import { MARK_FILTER_LIST_LABELS, type MarkFilters } from '../../models/mark-filters';
import type { MarkFilterSheetProps } from './model-mark-filter-sheet';

/**
 * Selects a private list or edits the queue filters. A decade shows a second row with its years.
 */
export function MarkFilterSheet({ category, filters, onClose, onApply }: MarkFilterSheetProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const { origin } = useWorkspace();
  const genres = useSyncExternalStore(subscribeGenres, currentGenres);
  const genreLabel = useGenreLabel();
  const [draft, setDraft] = useState<MarkFilters>(filters);
  const decade = periodDecade(draft.period);

  useEffect(() => loadGenres(origin), [origin]);

  const setPeriod = (period: MarkPeriod) => setDraft({ ...draft, period });
  const genreOptions = [...genres.values()]
    .filter((genre) => !genre.categories || genre.categories.includes(category))
    .map((genre) => ({ value: genre.key, label: genreLabel(genre.key) }))
    .sort((a, b) => a.label.localeCompare(b.label, locale));
  const countryOptions = MARK_COUNTRIES.map((code) => ({
    value: code,
    label: countryName(t, code, locale),
  })).sort((a, b) => a.label.localeCompare(b.label, locale));
  const anyGenre = { value: '', label: t('quickMarkingFilterAnyGenre') };
  const anyCountry = { value: '', label: t('quickMarkingFilterAnyCountry') };
  const years =
    decade === null
      ? []
      : Array.from({ length: 10 }, (_, index) => decade + index).filter(
          (year) => year <= new Date().getFullYear(),
        );

  return (
    <FilterSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t('filters')}
      onReset={() =>
        setDraft({ period: MarkPeriodPreset.All, genre: null, country: null, list: null })
      }
      applyLabel={t('quickMarkingFilterApply')}
      onApply={() => onApply(draft)}
    >
      <div className="filter-sheet__chips" role="group" aria-label={t('filters')}>
        <MarkFilterChip
          label={t('quickMarkingFilterQueue')}
          pressed={draft.list === null}
          onSelect={() => setDraft({ ...draft, list: null })}
        />
        {Object.values(MarkDecisionKind).map((list) => (
          <MarkFilterChip
            key={list}
            label={t(MARK_FILTER_LIST_LABELS[list])}
            pressed={draft.list === list}
            onSelect={() => setDraft({ ...draft, list })}
          />
        ))}
      </div>
      {draft.list === null && (
        <>
          <section className="filter-sheet__section">
            <h3 className="filter-sheet__caption">{t('quickMarkingFilterPeriod')}</h3>
            <div
              className="filter-sheet__chips"
              role="group"
              aria-label={t('quickMarkingFilterPeriod')}
            >
              <MarkFilterChip
                label={t('quickMarkingFilterAllYears')}
                pressed={draft.period === MarkPeriodPreset.All}
                onSelect={() => setPeriod(MarkPeriodPreset.All)}
              />
              {MARK_DECADES.map((value) => (
                <MarkFilterChip
                  key={value}
                  label={t('quickMarkingFilterDecade', { decade: value })}
                  pressed={decade === value}
                  onSelect={() => setPeriod(`${value}s`)}
                />
              ))}
              <MarkFilterChip
                label={t('quickMarkingFilterEarlier')}
                pressed={draft.period === MarkPeriodPreset.Earlier}
                onSelect={() => setPeriod(MarkPeriodPreset.Earlier)}
              />
            </div>
          </section>
          {decade !== null && (
            <section className="filter-sheet__section">
              <h3 className="filter-sheet__caption">{t('year')}</h3>
              <div className="filter-sheet__chips" role="group" aria-label={t('year')}>
                <MarkFilterChip
                  label={t('quickMarkingFilterAllDecade', { decade })}
                  pressed={draft.period === `${decade}s`}
                  onSelect={() => setPeriod(`${decade}s`)}
                />
                {years.map((year) => (
                  <MarkFilterChip
                    key={year}
                    label={String(year)}
                    pressed={draft.period === String(year)}
                    onSelect={() => setPeriod(`${year}`)}
                  />
                ))}
              </div>
            </section>
          )}
          <section className="filter-sheet__section">
            <h3 className="filter-sheet__caption">{t('quickMarkingFilterGenre')}</h3>
            <Select
              className="filter-sheet__select"
              dropdown
              aria-label={t('quickMarkingFilterGenre')}
              placeholder={anyGenre.label}
              value={draft.genre ?? ''}
              options={[anyGenre, ...genreOptions]}
              onValueChange={(value) => setDraft({ ...draft, genre: value || null })}
            />
          </section>
          {category !== Category.Anime && (
            <section className="filter-sheet__section">
              <h3 className="filter-sheet__caption">{t('quickMarkingFilterCountry')}</h3>
              <Select
                className="filter-sheet__select"
                dropdown
                aria-label={t('quickMarkingFilterCountry')}
                placeholder={anyCountry.label}
                value={draft.country ?? ''}
                options={[anyCountry, ...countryOptions]}
                onValueChange={(value) => setDraft({ ...draft, country: value || null })}
              />
            </section>
          )}
        </>
      )}
    </FilterSheet>
  );
}
