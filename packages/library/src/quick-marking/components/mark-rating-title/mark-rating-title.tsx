import { descriptionFor, entryTitleFor } from '@filecab/contracts';
import { Icon, IconName } from '@filecab/ui';
import { useTranslation } from 'react-i18next';
import { useInterfacePreferences } from '../../../hooks/use-interface-preferences';
import { usePosterSource } from '../../../poster/use-poster-source';
import type { MarkRatingTitleProps } from './model-mark-rating-title';
import './mark-rating-title.scss';

/** Shows the poster, title, year and description of the title to rate. */
export function MarkRatingTitle({ entry }: MarkRatingTitleProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const poster = usePosterSource(entry.snapshot);
  const title = entryTitleFor(entry, locale, t('Untitled')).text;
  const description = descriptionFor(entry.snapshot, locale, entry.comment, t('noDescription'));

  return (
    <div className="mark-rating-title">
      {poster.src ? (
        <img
          key={poster.imageKey}
          className="mark-rating-title__poster"
          src={poster.src}
          alt=""
          referrerPolicy="no-referrer"
          onError={poster.onError}
        />
      ) : (
        <div className="mark-rating-title__poster mark-rating-title__placeholder">
          <Icon name={IconName.Library} />
          <span>{t('noPoster')}</span>
        </div>
      )}
      <h2 className="mark-rating-title__name">{title}</h2>
      <p className="mark-rating-title__meta">
        {[entry.snapshot.year, t(entry.category)].filter((part) => part !== null).join(' · ')}
      </p>
      <p className="mark-rating-title__description">{description.text}</p>
    </div>
  );
}
