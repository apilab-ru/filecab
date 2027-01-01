import './job-fields.scss';

import type { Category } from '@filecab/contracts';
import { useInterfacePreferences, useTranslation } from '@filecab/library';
import { durationParts, formatDateTime } from '../../format';
import { OUTCOME_LABELS, QUEUE_SIZE_CATEGORIES } from '../job-card/model-job-card';
import { JobKind } from '../job-kind/job-kind';
import type { JobFieldsProps } from './model-job-fields';

/** Shows the counts, the times and the error of a job. */
export function JobFields({ job, now }: JobFieldsProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const counts = Object.entries(job.counts).filter(
    ([outcome, count]) => count && !QUEUE_SIZE_CATEGORIES.includes(outcome as Category),
  );
  const numbers = new Intl.NumberFormat(locale);
  const queueSize = QUEUE_SIZE_CATEGORIES.filter((category) => category in job.counts)
    .map((category) => {
      const count = (job.counts as Partial<Record<Category, number>>)[category] ?? 0;

      return `${t(OUTCOME_LABELS[category])} ${numbers.format(count)}`;
    })
    .join(' · ');
  const end = job.finishedAt ? Date.parse(job.finishedAt) : now;

  return (
    <div className="job-fields">
      {'kind' in job && <JobKind kind={job.kind} phase={job.phase} />}
      <dl className="job-fields__list">
        {counts.map(([outcome, count]) => (
          <div className="job-fields__row" key={outcome}>
            <dt className="job-fields__label">
              {t(OUTCOME_LABELS[outcome as keyof typeof OUTCOME_LABELS])}
            </dt>
            <dd className="job-fields__value">{count}</dd>
          </div>
        ))}
        {queueSize && (
          <div className="job-fields__row">
            <dt className="job-fields__label">{t('adminQueueSize')}</dt>
            <dd className="job-fields__value">{queueSize}</dd>
          </div>
        )}
        <div className="job-fields__row">
          <dt className="job-fields__label">{t('adminEntries')}</dt>
          <dd className="job-fields__value">{job.entries}</dd>
        </div>
        <div className="job-fields__row">
          <dt className="job-fields__label">{t('adminPauses')}</dt>
          <dd className="job-fields__value">{job.pauses}</dd>
        </div>
        <div className="job-fields__row">
          <dt className="job-fields__label">{t('adminStarted')}</dt>
          <dd className="job-fields__value">{formatDateTime(job.createdAt, locale)}</dd>
        </div>
        <div className="job-fields__row">
          <dt className="job-fields__label">{t('adminDuration')}</dt>
          <dd className="job-fields__value">
            {t('adminDurationValue', durationParts(end - Date.parse(job.createdAt)))}
          </dd>
        </div>
      </dl>
      {job.resumeAt && (
        <p className="job-fields__note">
          {t('adminContinues', { date: formatDateTime(job.resumeAt, locale) })}
        </p>
      )}
      {'error' in job && job.error && <p className="job-fields__error">{job.error}</p>}
    </div>
  );
}
