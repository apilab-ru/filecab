import './job-card.scss';

import { useId } from 'react';
import { useTranslation } from '@filecab/library';
import { displayState, JOB_STATE_LABELS } from '../../models/job-state';
import { JobFields } from '../job-fields/job-fields';
import { NextStart } from '../next-start/next-start';
import { RequestsToday } from '../requests-today/requests-today';
import type { JobCardProps } from './model-job-card';

/** Shows the latest job of one job type and one provider. */
export function JobCard({ title, status, now, oneTime = false, children }: JobCardProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const job = status?.job;
  const state = job && displayState(job, now);

  return (
    <article className="job-card" aria-labelledby={titleId}>
      <header className="job-card__header">
        <h2 className="job-card__title" id={titleId}>
          {title}
        </h2>
        {state && (
          <span className="job-card__state" data-state={state}>
            {t(JOB_STATE_LABELS[state])}
          </span>
        )}
      </header>
      {job && <JobFields job={job} now={now} />}
      {status && !job && <p className="job-card__empty">{t('adminNoJob')}</p>}
      {typeof status?.requestsToday === 'number' && <RequestsToday total={status.requestsToday} />}
      {!oneTime && status?.nextRunAt !== undefined && <NextStart nextRunAt={status.nextRunAt} />}
      {children}
    </article>
  );
}
