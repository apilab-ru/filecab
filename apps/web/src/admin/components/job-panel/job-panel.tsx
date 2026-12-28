import { useTranslation } from '@filecab/library';
import { ADMIN_JOBS, type AdminJobDefinition } from '../../models/admin-job';
import { useJobStatus } from '../../use-admin';
import { AdminError } from '../admin-error/admin-error';
import { JobActions } from '../job-actions/job-actions';
import { JobCard } from '../job-card/job-card';
import type { JobPanelProps } from './model-job-panel';

/** Reads the status of one job and shows its card, with the actions on request. */
export function JobPanel({ target, controls = false }: JobPanelProps) {
  const { t } = useTranslation();
  const status = useJobStatus(target);
  const { title, oneTime }: AdminJobDefinition = ADMIN_JOBS[target];

  return (
    <JobCard title={t(title)} status={status.data} now={status.dataUpdatedAt} oneTime={oneTime}>
      {status.isPending && <p className="job-card__empty">{t('adminLoading')}</p>}
      {status.isError && <AdminError error={status.error} onRetry={() => void status.refetch()} />}
      {controls && <JobActions target={target} status={status.data} />}
    </JobCard>
  );
}
