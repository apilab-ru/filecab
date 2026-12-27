import { CatalogImportJobState } from '@filecab/contracts';
import { useTranslation } from '@filecab/library';
import { ADMIN_JOBS } from '../../models/admin-job';
import { useJobStatus } from '../../use-admin';
import type { FailedJobWarningProps } from './model-failed-job-warning';

/** Shows a warning when the latest job of a target failed. */
export function FailedJobWarning({ target }: FailedJobWarningProps) {
  const { t } = useTranslation();
  const state = useJobStatus(target).data?.job?.state as string | undefined;

  if (state !== CatalogImportJobState.Failed) return null;

  return (
    <li className="overview-warnings__item">
      {t('adminFailedJobWarning', { job: t(ADMIN_JOBS[target].title) })}
    </li>
  );
}
