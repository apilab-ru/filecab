import './publish-entries.scss';

import { useTranslation } from '@filecab/library';
import { useAdminMutation } from '../../use-admin';
import { ActionButton } from '../action-button/action-button';
import { AdminError } from '../admin-error/admin-error';

/** Publishes the stored catalog data to the library entries, and shows the result. */
export function PublishEntries() {
  const { t } = useTranslation();
  const publish = useAdminMutation((api) => api.publishEntries());
  const label = t('adminPublish');

  return (
    <div className="publish-entries">
      <ActionButton
        label={label}
        disabled={publish.isPending}
        confirm={{ title: label, description: t('adminPublishWarning') }}
        onRun={() => publish.mutate()}
      />
      {publish.data && (
        <p className="publish-entries__result" role="status">
          {t('adminPublishResult', { items: publish.data.items, entries: publish.data.entries })}
        </p>
      )}
      {publish.isError && <AdminError error={publish.error} />}
    </div>
  );
}
