import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Category } from '@filecab/contracts';
import { Button, Icon, IconName } from '@filecab/ui';
import { useGenreLabel } from '../../../hooks/use-genre-label';
import { useInterfacePreferences } from '../../../hooks/use-interface-preferences';
import { countryName } from '../../domain/mark-countries';
import { markPeriodLabel } from '../../domain/mark-period-label';
import { MarkFilterSheet } from '../mark-filter-sheet/mark-filter-sheet';
import type { MarkFilterBarProps } from './model-mark-filter-bar';
import './mark-filter-bar.scss';

/**
 * Shows the period, the genre and, outside Anime, the country of production. Each button opens
 * the filter panel. The category is the category control of the library.
 */
export function MarkFilterBar({ filters, onChange }: MarkFilterBarProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const genreLabel = useGenreLabel();
  const [open, setOpen] = useState(false);
  const { period, genre, country, category } = filters;

  // A category change closes the panel, because the draft belongs to the earlier category.
  useEffect(() => setOpen(false), [category]);

  const buttons: { name: string; value: string }[] = [
    { name: t('quickMarkingFilterPeriod'), value: markPeriodLabel(t, period) },
    {
      name: t('quickMarkingFilterGenre'),
      value: genre ? genreLabel(genre) : t('quickMarkingFilterAnyGenre'),
    },
  ];

  if (category !== Category.Anime)
    buttons.push({
      name: t('quickMarkingFilterCountry'),
      value: country ? countryName(t, country, locale) : t('quickMarkingFilterAnyCountry'),
    });

  return (
    <div className="mark-filter-bar" role="group" aria-label={t('filters')}>
      {buttons.map(({ name, value }) => (
        <Button
          key={name}
          className="mark-filter-bar__filter"
          aria-label={`${name}: ${value}`}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <span className="mark-filter-bar__value">{value}</span>
          <Icon name={IconName.Down} />
        </Button>
      ))}
      {open && (
        <MarkFilterSheet
          filters={filters}
          onClose={() => setOpen(false)}
          onApply={(next) => {
            onChange(next);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}
