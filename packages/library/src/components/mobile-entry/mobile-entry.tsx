import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { entryTitleFor, titleFor } from '@filecab/contracts';
import { Button, Icon, IconName, RatingPicker } from '@filecab/ui';
import { progressChange } from '../../domain/entry-form';
import { providerRating } from '../../domain/provider-rating';
import { useEntryUpdate } from '../../hooks/use-entry-update';
import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import { useSwipeActions } from '../../hooks/use-swipe-actions';
import { LibraryLayout } from '../../models/library-layout';
import { ProgressControl } from '../progress-control/progress-control';
import { StatusDot } from '../status-dot/status-dot';
import { StatusSelect } from '../status-select/status-select';
import type { MobileEntryProps } from './model-mobile-entry';
import './mobile-entry.scss';

/**
 * Shows a saved entry or a catalog result in the mobile layout. A swipe to the left shows Edit and
 * Delete. A card has the status, rating and progress controls. A row shows them as text and opens
 * the editor.
 */
export function MobileEntry({
  entry,
  snapshot: catalogSnapshot,
  category,
  layout,
  edit,
  remove,
  primaryAction,
  showProviderRating = false,
  alert,
  readOnly = false,
}: MobileEntryProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const changes = useEntryUpdate(entry);
  const swipe = useSwipeActions(!readOnly && Boolean(remove));
  const [failedPoster, setFailedPoster] = useState<string | null>(null);
  const snapshot = entry?.snapshot ?? catalogSnapshot;

  if (!snapshot) return null;

  const list = layout === LibraryLayout.List;
  const controls = Boolean(entry) && !readOnly;
  const title = (
    entry ? entryTitleFor(entry, locale, t('Untitled')) : titleFor(snapshot, locale, t('Untitled'))
  ).text;
  const total = snapshot.episodeCount;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const progress = entry
    ? `${number.format(entry.progress)} / ${total === null ? '?' : number.format(total)}`
    : null;
  const score = showProviderRating
    ? providerRating(catalogSnapshot ?? snapshot)
    : (entry?.rating ?? 0);
  const rating = score > 0 ? `${showProviderRating ? '≈ ' : ''}★ ${number.format(score)}/10` : null;
  const meta = list
    ? [snapshot.year, rating, progress]
    : [snapshot.year, t(category), controls ? null : rating];
  const status = entry?.status && (list || !controls) ? entry.status : null;

  return (
    <li
      ref={swipe.root}
      className={`mobile-entry mobile-entry--${layout} local-library__entry`}
      data-swiped={swipe.open ? '' : undefined}
    >
      {/* The actions render only while the content moves, so no color shows at its corners. */}
      {!readOnly && remove && swipe.offset !== 0 && (
        <div className="mobile-entry__actions" aria-hidden={!swipe.open}>
          {edit && (
            <button
              type="button"
              className="mobile-entry__action mobile-entry__action--edit"
              tabIndex={swipe.open ? 0 : -1}
              onClick={() => {
                swipe.close();
                edit();
              }}
            >
              <Icon name={IconName.Edit} />
              {t('Edit')}
            </button>
          )}
          <button
            type="button"
            className="mobile-entry__action mobile-entry__action--delete"
            tabIndex={swipe.open ? 0 : -1}
            onClick={() => {
              swipe.close();
              remove();
            }}
          >
            <Icon name={IconName.Trash} />
            {t('Delete')}
          </button>
        </div>
      )}
      <div
        className="mobile-entry__content"
        style={{ transform: swipe.offset ? `translateX(${swipe.offset}px)` : undefined }}
        data-dragging={swipe.dragging ? '' : undefined}
        {...swipe.handlers}
      >
        {snapshot.posterUrl && failedPoster !== snapshot.posterUrl ? (
          <img
            className="mobile-entry__poster"
            src={snapshot.posterUrl}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setFailedPoster(snapshot.posterUrl)}
          />
        ) : (
          <div className="mobile-entry__poster mobile-entry__poster--empty">
            <Icon name={IconName.Library} />
          </div>
        )}
        <div className="mobile-entry__body">
          <span className="mobile-entry__title" title={title}>
            {edit && !readOnly ? (
              // In a row, this button covers the whole row, so a tap on the row opens the editor.
              <button type="button" className="mobile-entry__edit" onClick={edit}>
                {title}
              </button>
            ) : (
              title
            )}
          </span>
          <span className="mobile-entry__meta">
            {meta.filter((value) => value !== null).join(' · ')}
          </span>
          {!list && entry && readOnly && (
            <span className="mobile-entry__meta">
              {t('Progress')}: {progress}
            </span>
          )}
          {!list && controls && entry && (
            <>
              <div className="mobile-entry__controls">
                <StatusSelect
                  allowNone
                  className="mobile-entry__status-select"
                  value={entry.status}
                  disabled={changes.disabled || changes.busy}
                  onChange={(value) => void changes.update({ status: value })}
                />
                <span className="mobile-entry__rating">
                  <RatingPicker
                    value={entry.rating}
                    label={t('Rating')}
                    title={t('yourRating')}
                    clearLabel={t('clearRating')}
                    unratedLabel={t('unrated')}
                    disabled={changes.disabled}
                    busy={changes.busy}
                    error={changes.error}
                    onChange={(value) => changes.update({ rating: value })}
                  />
                </span>
              </div>
              <ProgressControl
                savedHint
                className="mobile-entry__progress"
                value={entry.progress}
                total={total}
                disabled={changes.disabled || changes.busy}
                onChange={(value) => void changes.update(progressChange(entry.status, value))}
              />
            </>
          )}
          {!list && primaryAction && (
            <Button
              className="fc-button--primary mobile-entry__primary"
              disabled={primaryAction.disabled}
              onClick={primaryAction.onClick}
            >
              {primaryAction.label}
            </Button>
          )}
          {alert && (
            <p className="mobile-entry__alert" role="alert">
              {alert}
            </p>
          )}
        </div>
        {list && primaryAction && (
          <Button
            className="fc-button--primary mobile-entry__primary"
            disabled={primaryAction.disabled}
            onClick={primaryAction.onClick}
          >
            {primaryAction.label}
          </Button>
        )}
        {status && (
          <span className={`mobile-entry__status mobile-entry__status--${status}`}>
            <StatusDot status={status} />
            {t(status)}
          </span>
        )}
      </div>
    </li>
  );
}
