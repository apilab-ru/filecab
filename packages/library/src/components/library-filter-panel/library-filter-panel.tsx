import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Status, EMPTY_LIBRARY_FILTERS, SortDirection } from '@filecab/contracts';
import { Select } from '@filecab/ui';
import { FilterSheet } from '../filter-sheet/filter-sheet';
import {
  cycleGenre,
  cycleStatus,
  genreFilterState,
  statusFilterState,
} from '../../domain/library-filters';
import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import { useGenreLabel } from '../../hooks/use-genre-label';
import { ChipFilterState, LIBRARY_VALUE_FILTER_SECTIONS } from '../../models/library-filters';
import { SORT_FIELDS } from '../library-browser-pagination/model-library-browser-pagination';
import { SORT_ORDER_LABELS } from '../library-browser/model-library-browser';
import { StatusDot } from '../status-dot/status-dot';
import {
  RATING_SCORES,
  SHOWN_GENRES,
  type LibraryFilterPanelProps,
} from './model-library-filter-panel';

/** Reads a year field. A blank or invalid value is no bound. */
function yearValue(text: string): number | null {
  const year = Number(text);

  return text.trim() && Number.isSafeInteger(year) && year > 0 ? year : null;
}

/**
 * Edits the library filters and sort as a draft. The full page shows it as a dialog, the mobile
 * layout as a sheet at the bottom of the screen.
 */
export function LibraryFilterPanel({
  open,
  onOpenChange,
  filters,
  sort,
  order,
  genres,
  count,
  onDraftChange,
  onApply,
  offered,
}: LibraryFilterPanelProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const labelOf = useGenreLabel();
  const [draft, setDraft] = useState(filters);
  const [draftSort, setDraftSort] = useState(sort);
  const [draftOrder, setDraftOrder] = useState(order);
  const [allGenres, setAllGenres] = useState(false);

  useEffect(() => onDraftChange(draft), [draft]);

  // The year fields keep the typed text. Only a valid year becomes a bound.
  const [years, setYears] = useState({
    from: filters.yearFrom === null ? '' : String(filters.yearFrom),
    to: filters.yearTo === null ? '' : String(filters.yearTo),
  });
  const changeYear = (bound: 'from' | 'to', text: string) => {
    const digits = text.replace(/\D/g, '');

    setYears({ ...years, [bound]: digits });
    setDraft({ ...draft, [bound === 'from' ? 'yearFrom' : 'yearTo']: yearValue(digits) });
  };
  const number = new Intl.NumberFormat(locale);
  const shownGenres = allGenres ? genres : genres.slice(0, SHOWN_GENRES);
  const scores = [
    { value: '', label: '—' },
    ...RATING_SCORES.map((score) => ({ value: String(score), label: number.format(score) })),
  ];

  return (
    <FilterSheet
      open={open}
      onOpenChange={onOpenChange}
      onReset={() => {
        setDraft(EMPTY_LIBRARY_FILTERS);
        setYears({ from: '', to: '' });
      }}
      applyLabel={count === null ? t('showTitlesCounting') : t('showTitles', { count })}
      onApply={() => onApply(draft, draftSort, draftOrder)}
    >
      <section className="filter-sheet__section" aria-label={t('Status')}>
        <div className="filter-sheet__caption-row">
          <h3 className="filter-sheet__caption">{t('Status')}</h3>
          <span className="filter-sheet__hint">{t('chipExcludeHint')}</span>
        </div>
        <div className="filter-sheet__chips" role="group" aria-label={t('Status')}>
          {Object.values(Status).map((status) => {
            const state = statusFilterState(draft, status);

            return (
              <button
                key={status}
                type="button"
                className="filter-sheet__chip"
                data-state={state}
                aria-pressed={state !== ChipFilterState.None}
                aria-description={
                  state === ChipFilterState.Excluded ? t('chipExcluded') : undefined
                }
                onClick={() => setDraft(cycleStatus(draft, status))}
              >
                <StatusDot status={status} />
                {t(status)}
              </button>
            );
          })}
        </div>
        <p className="filter-sheet__hint">{t('hiddenFilterHint')}</p>
      </section>
      {LIBRARY_VALUE_FILTER_SECTIONS.filter(({ field }) => offered[field]).map(
        ({ field, value, caption, chip, help }) => (
          <section key={field} className="filter-sheet__section">
            <h3 className="filter-sheet__caption">{t(caption)}</h3>
            <div className="filter-sheet__chips" role="group" aria-label={t(caption)}>
              <button
                type="button"
                className="filter-sheet__chip"
                aria-pressed={draft[field] === value}
                onClick={() =>
                  setDraft({ ...draft, [field]: draft[field] === value ? null : value })
                }
              >
                {t(chip)}
              </button>
            </div>
            <p className="filter-sheet__hint">{t(help)}</p>
          </section>
        ),
      )}
      <div className="filter-sheet__ranges">
        <section className="filter-sheet__section">
          <h3 className="filter-sheet__caption">{t('Rating')}</h3>
          <div className="filter-sheet__range">
            <Select
              className="filter-sheet__select"
              aria-label={t('ratingFrom')}
              disabled={draft.unrated}
              placeholder="—"
              value={draft.ratingFrom === null ? '' : String(draft.ratingFrom)}
              options={scores}
              onValueChange={(value) =>
                setDraft({ ...draft, ratingFrom: value ? Number(value) : null })
              }
            />
            <span aria-hidden="true">–</span>
            <Select
              className="filter-sheet__select"
              aria-label={t('ratingTo')}
              disabled={draft.unrated}
              placeholder="—"
              value={draft.ratingTo === null ? '' : String(draft.ratingTo)}
              options={scores}
              onValueChange={(value) =>
                setDraft({ ...draft, ratingTo: value ? Number(value) : null })
              }
            />
          </div>
          {offered.unrated && (
            <div className="filter-sheet__chips">
              <button
                type="button"
                className="filter-sheet__chip"
                aria-label={t('unrated')}
                aria-pressed={Boolean(draft.unrated)}
                onClick={() =>
                  setDraft({
                    ...draft,
                    unrated: draft.unrated ? undefined : true,
                    ratingFrom: null,
                    ratingTo: null,
                  })
                }
              >
                {t('unrated')}
              </button>
            </div>
          )}
        </section>
        <section className="filter-sheet__section">
          <h3 className="filter-sheet__caption">{t('year')}</h3>
          <div className="filter-sheet__range">
            <input
              className="filter-sheet__input"
              aria-label={t('yearFrom')}
              placeholder={t('from')}
              inputMode="numeric"
              maxLength={4}
              value={years.from}
              onChange={(event) => changeYear('from', event.target.value)}
            />
            <span aria-hidden="true">–</span>
            <input
              className="filter-sheet__input"
              aria-label={t('yearTo')}
              placeholder={t('to')}
              inputMode="numeric"
              maxLength={4}
              value={years.to}
              onChange={(event) => changeYear('to', event.target.value)}
            />
          </div>
        </section>
      </div>
      {genres.length > 0 && (
        <section className="filter-sheet__section">
          <div className="filter-sheet__caption-row">
            <h3 className="filter-sheet__caption">{t('genres')}</h3>
            <span className="filter-sheet__hint">{t('chipExcludeHint')}</span>
          </div>
          <div className="filter-sheet__chips" role="group" aria-label={t('genres')}>
            {shownGenres.map((genre) => {
              const state = genreFilterState(draft, genre);

              return (
                <button
                  key={genre}
                  type="button"
                  className="filter-sheet__chip"
                  data-state={state}
                  aria-pressed={state !== ChipFilterState.None}
                  aria-description={
                    state === ChipFilterState.Excluded ? t('chipExcluded') : undefined
                  }
                  onClick={() => setDraft(cycleGenre(draft, genre))}
                >
                  {labelOf(genre)}
                </button>
              );
            })}
            {!allGenres && genres.length > SHOWN_GENRES && (
              <button
                type="button"
                className="filter-sheet__chip"
                onClick={() => setAllGenres(true)}
              >
                {t('moreGenres', { count: genres.length - SHOWN_GENRES })}
              </button>
            )}
          </div>
        </section>
      )}
      <section className="filter-sheet__section">
        <h3 className="filter-sheet__caption">{t('sortBy')}</h3>
        <div className="filter-sheet__chips" role="group" aria-label={t('sortBy')}>
          {SORT_FIELDS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              className="filter-sheet__chip"
              aria-pressed={draftSort === value}
              onClick={() => setDraftSort(value)}
            >
              {t(label)}
            </button>
          ))}
        </div>
        <div className="filter-sheet__order" role="group" aria-label={t('order')}>
          {[SortDirection.Desc, SortDirection.Asc].map((direction) => (
            <button
              key={direction}
              type="button"
              className="filter-sheet__order-option"
              aria-pressed={draftOrder === direction}
              onClick={() => setDraftOrder(direction)}
            >
              {t(
                direction === SortDirection.Asc
                  ? SORT_ORDER_LABELS[draftSort].ascending
                  : SORT_ORDER_LABELS[draftSort].descending,
              )}
            </button>
          ))}
        </div>
      </section>
    </FilterSheet>
  );
}
