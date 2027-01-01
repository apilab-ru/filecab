import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Status, entryTitleFor, normalizeSourceUrl, titleFor } from '@filecab/contracts';
import { Button, Icon, IconName, RatingPicker } from '@filecab/ui';
import { catalogResultState, useCatalogSelect } from '../../hooks/use-catalog-select';
import { progressChange, ratingChange, statusChange } from '../../domain/entry-form';
import { useEntryUpdate } from '../../hooks/use-entry-update';
import { ProgressControl } from '../progress-control/progress-control';
import { DetailsToggle } from '../details-toggle/details-toggle';
import { TitleDetails } from '../title-details/title-details';
import { StatusSelect } from '../status-select/status-select';
import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import { useWorkspace } from '../../hooks/use-workspace';
import type { PopupCardProps } from './model-popup-card';
import './popup-card.scss';
import { usePosterSource } from '../../poster/use-poster-source';

/**
 * Shows one title in the popup. A saved entry changes status, rating and progress directly.
 * An unsaved catalog result offers Add, which opens the editor. On the Page tab, a click on a saved
 * card links the page to that entry. The Details button shows the details in place of the body.
 */
export function PopupCard({ record, row: givenRow, link }: PopupCardProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const { state, draft, open } = useWorkspace();
  const select = useCatalogSelect();
  const { saved, conflict } = record
    ? catalogResultState(state.rows, record)
    : { saved: undefined, conflict: false };
  const row = givenRow ?? saved;
  const entry = row?.entry;
  const changes = useEntryUpdate(entry);
  const [details, setDetails] = useState(false);
  const detailsId = useId();
  const detailsToggle = useRef<HTMLButtonElement>(null);
  const snapshot = entry?.snapshot ?? record?.snapshot;
  const poster = usePosterSource(snapshot);

  if (!snapshot) return null;

  const title = (
    entry ? entryTitleFor(entry, locale, t('Untitled')) : titleFor(snapshot, locale, t('Untitled'))
  ).text;
  const total = snapshot.episodeCount;
  const number = new Intl.NumberFormat(locale);
  const pageLink = link ? normalizeSourceUrl(link) : null;
  const linked = Boolean(
    pageLink && entry?.sources.some((source) => source.normalizedUrl === pageLink),
  );
  const blocked = conflict || Boolean(draft) || !state.repository;
  // On the Page tab, a click on a saved card that does not hold the page link links the page to
  // it. The save removes the link from the entry that held it. Other clicks open the editor.
  const linksPage = Boolean(link && entry && !linked);
  const pick = () => {
    if (linksPage && link) void changes.update({ sourceUrls: [link] });
    else if (record) select(record, link);
    else if (row) open(row.entry.category, row, undefined, undefined, link ? { link } : undefined);
  };
  const pickTitle = linksPage ? t('linkToPage') : undefined;

  return (
    <li
      className="popup-card"
      onKeyDown={(event) => {
        if (details && event.key === 'Escape') {
          setDetails(false);
          detailsToggle.current?.focus();
        }
      }}
    >
      <div className="popup-card__artwork">
        <button
          type="button"
          className="popup-card__poster-button"
          // The title button carries the same action for keyboard and screen reader users.
          tabIndex={-1}
          aria-hidden="true"
          disabled={blocked || changes.busy}
          title={pickTitle}
          onClick={pick}
        >
          {poster.src ? (
            <img
              key={poster.imageKey}
              className="popup-card__poster"
              src={poster.src}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={poster.onError}
            />
          ) : (
            <span className="popup-card__poster popup-card__poster--empty">
              <Icon name={IconName.Library} />
            </span>
          )}
        </button>
        <DetailsToggle
          ref={detailsToggle}
          className="popup-card__details-toggle"
          open={details}
          controls={detailsId}
          onToggle={() => setDetails(!details)}
        />
      </div>
      <div className="popup-card__body">
        <div className="popup-card__heading">
          <button
            type="button"
            className="popup-card__title local-library__entry-title"
            title={pickTitle ?? title}
            disabled={blocked || changes.busy}
            onClick={pick}
          >
            {title}
          </button>
          {linked && (
            <span className="popup-card__linked" role="img" aria-label={t('pageLinked')}>
              <Icon name={IconName.Link} />
            </span>
          )}
        </div>
        {snapshot.year !== null && <span className="popup-card__year">{snapshot.year}</span>}
        {entry ? (
          <>
            <div className="popup-card__row">
              <StatusSelect
                value={entry.status}
                disabled={changes.disabled}
                onChange={(status) => void changes.update(statusChange(status, total))}
              />
              <span className="popup-card__rating">
                <RatingPicker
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
              </span>
            </div>
            {/* A watched title has seen every episode, so the card has no progress. */}
            {entry.status !== Status.Complete && (
              <ProgressControl
                value={entry.progress}
                total={total}
                disabled={changes.disabled}
                onChange={(progress) => void changes.update(progressChange(entry.status, progress))}
              />
            )}
            {changes.error && (
              <span className="popup-card__alert" role="alert">
                {changes.error}
              </span>
            )}
          </>
        ) : (
          <>
            {total !== null && (
              <span className="popup-card__year">
                {t('episodes')}: {number.format(total)}
              </span>
            )}
            <Button
              className="popup-card__add fc-button--primary"
              disabled={blocked}
              onClick={pick}
            >
              <Icon name={IconName.Plus} />
              {t('addTitle')}
            </Button>
          </>
        )}
        {conflict && (
          <span className="popup-card__alert" role="alert">
            {t('catalogIdentityConflict')}
          </span>
        )}
      </div>
      {details && (
        <TitleDetails
          id={detailsId}
          title={title}
          snapshot={snapshot}
          comment={entry?.comment ?? ''}
          sources={entry?.sources ?? []}
        />
      )}
    </li>
  );
}
