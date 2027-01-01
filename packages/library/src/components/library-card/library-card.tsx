import { useId, useRef } from 'react';
import { progressChange, ratingChange, statusChange } from '../../domain/entry-form';
import { useEntryUpdate } from '../../hooks/use-entry-update';
import { ProgressControl } from '../progress-control/progress-control';
import { StatusSelect } from '../status-select/status-select';
import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import { useTranslation } from 'react-i18next';
import './library-card.scss';
import { usePosterSource } from '../../poster/use-poster-source';

import { useLocalStore } from '../../hooks/use-local-store';

import {
  Category,
  Status,
  descriptionFor,
  entryTitleFor,
  providerRating,
  titleFor,
} from '@filecab/contracts';
import { Button, Icon, IconName, RatingPicker } from '@filecab/ui';
import { TitleGenres } from '../title-genres/title-genres';
import { TitleDetails } from '../title-details/title-details';
import { DetailsToggle } from '../details-toggle/details-toggle';
import { DescriptionSource } from '../description-source/description-source';
import { descriptionSourceFor } from '../../domain/description-source';
import type { LibraryCardProps } from './model-library-card';

const CARD_CONTROL_SELECTOR =
  'button, input, select, textarea, label, summary, a, [role="button"], [role="combobox"], .progress-control__track, .title-details';

/** Renders the shared title card with catalog metadata and optional personal state. */
export function LibraryCard({
  entry,
  snapshot: catalogSnapshot,
  primaryAction,
  showProviderRating = false,
  alert,
  edit,
  remove,
  onGenre,
  category,
  element: Root = 'li',
  progressHint = false,
  readOnly = false,
}: LibraryCardProps) {
  const { t } = useTranslation();
  const changes = useEntryUpdate(entry);
  const titleElement = useRef<HTMLSpanElement>(null);
  const { locale } = useInterfacePreferences();
  const detailsId = useId();
  const detailsToggle = useRef<HTMLButtonElement>(null);
  const [{ details }, { details: setDetails }] = useLocalStore(() => ({ details: false }));
  const snapshot = entry?.snapshot ?? catalogSnapshot;
  const poster = usePosterSource(snapshot);

  if (!snapshot) return null;

  const title = (
    entry ? entryTitleFor(entry, locale, t('Untitled')) : titleFor(snapshot, locale, t('Untitled'))
  ).text;
  const total = snapshot.episodeCount;
  // A film has no episodes to track, and a watched title has seen them all, so the card has no
  // progress.
  const progress =
    entry !== undefined && entry.category !== Category.Films && entry.status !== Status.Complete;
  const providerScore = providerRating(catalogSnapshot ?? snapshot);
  const rating = showProviderRating ? providerScore : (entry?.rating ?? 0);
  const ratingNumber = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const ratingPrefix = showProviderRating ? '≈ ' : '';
  // A read-only card shows the description in its body instead of the Details button.
  const description = readOnly
    ? descriptionFor(snapshot, locale, entry?.comment ?? '', t('noDescription'))
    : null;
  const descriptionSource = description ? descriptionSourceFor(snapshot, description) : null;
  const metadata = [snapshot.year, category ? t(category) : null].filter((item) => item !== null);
  const ratingText =
    rating > 0 ? `${ratingPrefix}${ratingNumber.format(rating)} / 10` : t('unrated');

  return (
    <Root
      className="library-card local-library__entry"
      onClick={(event) => {
        const { target, currentTarget } = event;

        if (
          edit &&
          target instanceof Element &&
          currentTarget.contains(target) &&
          !target.closest(CARD_CONTROL_SELECTOR)
        ) {
          edit();
        }
      }}
      onKeyDown={(event) => {
        if (details && event.key === 'Escape') {
          setDetails(false);
          detailsToggle.current?.focus();
        }
      }}
    >
      <div className="library-card__artwork">
        {poster.src ? (
          <img
            key={poster.imageKey}
            className="library-card__poster"
            src={poster.src}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={poster.onError}
          />
        ) : (
          <div className="library-card__placeholder">
            <Icon name={IconName.Library} />
            <span className="library-card__placeholder-label">{t('noPoster')}</span>
          </div>
        )}
        {entry && readOnly && entry.status && (
          <span className={`library-card__status-text library-card__status-text--${entry.status}`}>
            {t(entry.status)}
          </span>
        )}
        {entry && !readOnly && (
          <StatusSelect
            allowNone
            className="library-card__status"
            value={entry.status}
            disabled={changes.disabled}
            onChange={(status) => void changes.update(statusChange(status, total))}
          />
        )}
      </div>
      <div className="library-card__body">
        <span
          ref={titleElement}
          className="library-card__title local-library__entry-title"
          title={title}
        >
          {edit ? (
            <button
              type="button"
              className="library-card__edit"
              aria-label={t('Edit')}
              aria-description={title}
              onClick={edit}
            >
              <span className="library-card__title-text">{title}</span>
            </button>
          ) : (
            <span className="library-card__title-text">{title}</span>
          )}
        </span>
        {remove && (
          <Button className="library-card__delete" aria-label={t('Delete')} onClick={remove}>
            <Icon name={IconName.Trash} />
          </Button>
        )}
        {metadata.length > 0 && <span className="library-card__year">{metadata.join(' · ')}</span>}
        {entry && progress && readOnly && entry.progress !== null && (
          <span className="library-card__progress-text">
            {t('Progress')}: {entry.progress}
            {total ? ` / ${total}` : ''}
          </span>
        )}
        {entry && progress && !readOnly && (
          <ProgressControl
            savedHint={progressHint}
            className="library-card__episodes"
            value={entry.progress}
            total={total}
            disabled={changes.disabled}
            onChange={(progress) => void changes.update(progressChange(entry.status, progress))}
          />
        )}
        {(entry || showProviderRating) && (
          <span
            className={`library-card__rating${rating > 0 ? ' library-card__rating--rated' : ''}`}
            title={showProviderRating ? t('approximateProviderRating') : t('Rating')}
          >
            {entry && !readOnly ? (
              <RatingPicker
                anchor={() =>
                  titleElement.current?.closest('.title-results--list')
                    ? null
                    : titleElement.current
                }
                value={entry.rating}
                label={t('Rating')}
                title={t('yourRating')}
                clearLabel={t('clearRating')}
                unratedLabel={t('unrated')}
                disabled={changes.disabled}
                busy={changes.busy}
                error={changes.error}
                onChange={(rating) => changes.update(ratingChange(entry.status, rating, total))}
              />
            ) : (
              <>
                <span className="library-card__star">
                  <Icon name={rating > 0 ? IconName.Star : IconName.StarOutline} />
                </span>
                {ratingText}
              </>
            )}
          </span>
        )}
        {description && (
          <p
            className={`library-card__description library-card__description--${description.origin}`}
          >
            {description.text}
          </p>
        )}
        {description && <DescriptionSource source={descriptionSource} />}
        {primaryAction && (
          <Button
            className={`library-card__primary-action ${primaryAction.appearance === 'link' ? 'library-card__primary-action--link' : 'fc-button--primary'}`}
            disabled={primaryAction.disabled}
            onClick={primaryAction.onClick}
          >
            {primaryAction.appearance === 'link' && <Icon name={IconName.Link} />}
            {primaryAction.label}
          </Button>
        )}
        {alert && (
          <p className="library-card__alert" role="alert">
            {alert}
          </p>
        )}
      </div>
      <div className="library-card__overlay-bar">
        <TitleGenres genres={snapshot.genres} onSelect={onGenre} />
        {!readOnly && (
          <DetailsToggle
            ref={detailsToggle}
            className="library-card__details-toggle"
            open={details}
            controls={detailsId}
            onToggle={() => setDetails(!details)}
          />
        )}
      </div>
      {details && (
        <TitleDetails
          id={detailsId}
          title={title}
          snapshot={snapshot}
          comment={entry?.comment ?? ''}
          sources={entry?.sources ?? []}
          onGenre={onGenre}
        />
      )}
    </Root>
  );
}
