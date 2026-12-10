import './public-library-card.scss';

import { Link } from 'react-router-dom';
import { emptySnapshot, titleFor } from '@filecab/contracts';
import { useInterfacePreferences, useTranslation } from '@filecab/library';
import { Icon, IconName } from '@filecab/ui';
import { relativeDate } from '../../relative-date';
import {
  avatarColor,
  COUNT_LABELS,
  POSTER_PLACES,
  type PublicLibraryCardProps,
} from './model-public-library-card';

/** Summarizes one public library. The whole card opens it. */
export function PublicLibraryCard({ library }: PublicLibraryCardProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const { username, updatedAt, counts, posters, watching } = library;
  const number = new Intl.NumberFormat(locale);

  return (
    <li className="public-library-card">
      <div className="public-library-card__header">
        <span
          className="public-library-card__avatar"
          style={{ background: avatarColor(username) }}
          aria-hidden="true"
        >
          {username[0]!.toUpperCase()}
        </span>
        <div className="public-library-card__owner">
          <Link className="public-library-card__link" to={`/u/${encodeURIComponent(username)}`}>
            {username}
          </Link>
          <span className="public-library-card__updated">
            {t('publicLibrariesUpdated', { date: relativeDate(updatedAt, locale) })}
          </span>
        </div>
        <Icon name={IconName.Forward} />
      </div>
      <dl className="public-library-card__counts">
        {COUNT_LABELS.map(({ category, label }) => (
          <div className="public-library-card__count" key={category}>
            <dt className="public-library-card__count-label">{t(label)}</dt>
            <dd className="public-library-card__count-value">{number.format(counts[category])}</dd>
          </div>
        ))}
      </dl>
      <div className="public-library-card__posters" aria-hidden="true">
        {Array.from({ length: POSTER_PLACES }, (_, index) => {
          const poster = posters[index];

          return (
            <span className="public-library-card__poster" key={poster ?? index}>
              {poster && (
                <img
                  className="public-library-card__poster-image"
                  src={poster}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onError={(event) => {
                    event.currentTarget.hidden = true;
                  }}
                />
              )}
            </span>
          );
        })}
      </div>
      {watching && (
        <p className="public-library-card__watching">
          {t('publicLibrariesWatching')}{' '}
          <strong className="public-library-card__watching-title">
            {
              titleFor(
                { ...emptySnapshot(), titles: watching.titles },
                locale,
                t('Untitled'),
                watching.userTitle,
              ).text
            }
          </strong>
        </p>
      )}
    </li>
  );
}
