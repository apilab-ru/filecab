import { Button, Icon, IconName } from '@filecab/ui';
import { useTranslation } from 'react-i18next';
import { markNextLabel } from '../../models/mark-next-label';
import type { MarkSummaryProps } from './model-mark-summary';
import './mark-summary.scss';

/** The totals in display order, each with its label. */
const SUMMARY_ROWS = [
  { total: 'seen', labelKey: 'quickMarkingSummarySeen' },
  { total: 'planned', labelKey: 'planned' },
  { total: 'otherStatuses', labelKey: 'quickMarkingSummaryOtherStatuses' },
  { total: 'notSeen', labelKey: 'quickMarkingSummaryNotSeen' },
  { total: 'unsure', labelKey: 'quickMarkingListsUnsure' },
] as const;

/** Shows the totals of a session with Rate added, the next step, Open library and Done. */
export function MarkSummary({
  category,
  periodLabel,
  answered,
  total,
  summary,
  watching,
  exhausted,
  next,
  onRateAdded,
  onNext,
  onOpenLibrary,
  onDone,
}: MarkSummaryProps) {
  const { t } = useTranslation();
  const added = summary.rateAddedEntryIds;

  return (
    <section className="mark-summary">
      <p className="mark-summary__context">
        {t(category)} · {periodLabel}
      </p>
      <h2 className="mark-summary__title">{t('quickMarkingSummaryFinished')}</h2>
      <p className="mark-summary__text">
        {t('quickMarkingSummaryAnswered', { answered, total })}
        {exhausted && ` ${t('quickMarkingSummaryLastSession')}`}
      </p>
      <dl className="mark-summary__totals">
        {SUMMARY_ROWS.map((row) => (
          <div key={row.total} className="mark-summary__row" data-total={row.total}>
            <dt className="mark-summary__label">
              {t(row.labelKey)}
              {row.total === 'seen' && watching > 0 && (
                <span className="mark-summary__note">
                  {t('quickMarkingSummaryIncludingWatching', { count: watching })}
                </span>
              )}
            </dt>
            <dd className="mark-summary__value">{summary[row.total]}</dd>
          </div>
        ))}
      </dl>
      <div className="mark-summary__actions">
        {added.length > 0 && (
          <Button
            className="fc-button--primary mark-summary__action mark-summary__action--wide"
            onClick={() => onRateAdded(added)}
          >
            <Icon name={IconName.Star} />
            {t('quickMarkingRateAdded')} · {added.length}
          </Button>
        )}
        {next && (
          <Button className="mark-summary__action mark-summary__action--wide" onClick={onNext}>
            {markNextLabel(t, next)}
            <Icon name={IconName.Forward} />
          </Button>
        )}
        <Button className="mark-summary__action" onClick={onOpenLibrary}>
          {t('quickMarkingSummaryOpenLibrary')}
        </Button>
        <Button className="mark-summary__action" onClick={onDone}>
          {t('quickMarkingSummaryDone')}
        </Button>
      </div>
      <p className="mark-summary__hint">{t('quickMarkingSummaryUndoHint')}</p>
    </section>
  );
}
