import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { entryTitleFor, titleFor } from '@filecab/contracts';
import { Button, Icon, IconName } from '@filecab/ui';
import { providerRating } from '../../domain/provider-rating';
import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import { StatusDot } from '../status-dot/status-dot';
import type { MobileRowProps } from './model-mobile-row';
import './mobile-row.scss';

/**
 * Shows a compact row of the mobile list: a small poster, the title, the year, the rating and the
 * progress as text, and the status. A tap on the row opens the editor.
 */
export function MobileRow({
  entry,
  snapshot: catalogSnapshot,
  edit,
  primaryAction,
  showProviderRating = false,
  alert,
  readOnly = false,
}: MobileRowProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const [failedPoster, setFailedPoster] = useState<string | null>(null);
  const snapshot = entry?.snapshot ?? catalogSnapshot;

  if (!snapshot) return null;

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
  const meta = [snapshot.year, rating, progress].filter((value) => value !== null);

  return (
    <div className="mobile-row local-library__entry">
      {snapshot.posterUrl && failedPoster !== snapshot.posterUrl ? (
        <img
          className="mobile-row__poster"
          src={snapshot.posterUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailedPoster(snapshot.posterUrl)}
        />
      ) : (
        <div className="mobile-row__poster mobile-row__poster--empty">
          <Icon name={IconName.Library} />
        </div>
      )}
      <div className="mobile-row__body">
        <span className="mobile-row__title" title={title}>
          {edit && !readOnly ? (
            // The button covers the whole row, so a tap on the row opens the editor.
            <button type="button" className="mobile-row__edit" onClick={edit}>
              {title}
            </button>
          ) : (
            title
          )}
        </span>
        <span className="mobile-row__meta">{meta.join(' · ')}</span>
        {alert && (
          <p className="mobile-row__alert" role="alert">
            {alert}
          </p>
        )}
      </div>
      {primaryAction && (
        <Button
          className="fc-button--primary mobile-row__primary"
          disabled={primaryAction.disabled}
          onClick={primaryAction.onClick}
        >
          {primaryAction.label}
        </Button>
      )}
      {entry?.status && (
        <span className="mobile-row__status">
          <StatusDot status={entry.status} />
          {t(entry.status)}
        </span>
      )}
    </div>
  );
}
