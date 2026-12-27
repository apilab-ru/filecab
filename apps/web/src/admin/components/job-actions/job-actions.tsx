import './job-actions.scss';

import { useTranslation } from '@filecab/library';
import { ADMIN_JOBS } from '../../models/admin-job';
import { displayState, isJobActive, JOB_STATE_LABELS } from '../../models/job-state';
import { OperatorApiError } from '../../models/operator-api-error';
import { useJobAction } from '../../use-admin';
import { ActionButton } from '../action-button/action-button';
import { AdminError } from '../admin-error/admin-error';
import type { JobActionsProps } from './model-job-actions';

/** Starts and stops one job, and shows the result of the latest action. */
export function JobActions({ target, status }: JobActionsProps) {
  const { t } = useTranslation();
  const action = useJobAction(target);
  const { title, startWarning } = ADMIN_JOBS[target];
  const job = t(title);
  const active = isJobActive(status?.job);
  const result = action.data?.job;
  const turnedOff =
    action.variables === true &&
    action.error instanceof OperatorApiError &&
    action.error.status === 503;

  return (
    <div className="job-actions">
      <div className="job-actions__buttons">
        <ActionButton
          label={t('adminStart')}
          disabled={!status || active || action.isPending}
          confirm={
            startWarning && {
              title: t('adminStartTitle', { job }),
              description: t(startWarning),
            }
          }
          onRun={() => action.mutate(true)}
        />
        {active && (
          <ActionButton
            label={t('adminStop')}
            disabled={action.isPending}
            confirm={{
              title: t('adminStopTitle', { job }),
              description: t('adminStopWarning'),
            }}
            onRun={() => action.mutate(false)}
          />
        )}
      </div>
      {result && (
        <p className="job-actions__result" role="status">
          {t('adminActionDone', {
            state: t(JOB_STATE_LABELS[displayState(result, action.submittedAt)]),
          })}
        </p>
      )}
      {action.isError && (
        <AdminError error={action.error} message={turnedOff ? t('adminJobOff') : undefined} />
      )}
    </div>
  );
}
