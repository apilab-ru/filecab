import './genre-summary.scss';

import { useInterfacePreferences, useTranslation } from '@filecab/library';
import type { GenreSummaryProps } from './model-genre-summary';

/** Shows the provider, the external ID, the labels and the current genre of a review row. */
export function GenreSummary({ provider, externalId, labels, genreId, genres }: GenreSummaryProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const current = genres.find((genre) => genre.genreId === genreId);

  return (
    <div className="genre-summary">
      <p className="genre-summary__title">
        {provider} · {externalId}
      </p>
      <p className="genre-summary__line">
        {[...new Set(Object.values(labels))].filter(Boolean).join(' / ')}
      </p>
      <p className="genre-summary__line">
        {t('adminCurrentGenre', { genre: current?.labels[locale] ?? genreId ?? t('adminNone') })}
      </p>
    </div>
  );
}
