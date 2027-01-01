import { useTranslation } from 'react-i18next';
import { Format, providerRating } from '@filecab/contracts';
import { Icon, IconName } from '@filecab/ui';
import { useGenreLabel } from '../../../hooks/use-genre-label';
import { useInterfacePreferences } from '../../../hooks/use-interface-preferences';
import type { MarkTitleFactsProps } from './model-mark-title-facts';
import './mark-title-facts.scss';

/** Shows the genres, the episode count of a series and the approximate provider rating. */
export function MarkTitleFacts({ snapshot, hideEpisodes }: MarkTitleFactsProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const labelOf = useGenreLabel();
  const rating = providerRating(snapshot);
  const episodes = hideEpisodes || snapshot.format === Format.Movie ? null : snapshot.episodeCount;

  // An empty list would still take a gap in its panel.
  if (snapshot.genres.length === 0 && episodes === null && rating <= 0) return null;

  return (
    <ul className="mark-title-facts">
      {snapshot.genres.map((genre) => (
        <li className="mark-title-facts__item" key={genre}>
          {labelOf(genre)}
        </li>
      ))}
      {episodes !== null && (
        <li className="mark-title-facts__item">{t('episodeCount', { count: episodes })}</li>
      )}
      {rating > 0 && (
        <li className="mark-title-facts__item" title={t('approximateProviderRating')}>
          <Icon name={IconName.Star} />
          {`≈ ${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(rating)}`}
        </li>
      )}
    </ul>
  );
}
