import './sync-status-row.scss';

import { useTranslation } from 'react-i18next';
import { Icon, IconName } from '@filecab/ui';
import { relativeTime } from '../../domain/account-state';
import { SyncDisplayStatus } from '../../models/sync-display-status';
import { SYNC_STATUS_LABELS, type SyncStatusRowProps } from './model-sync-status-row';

/** Shows the time of the last observed replication, or else the current status. */
export function SyncStatusRow({ status, lastSuccess, locale, now }: SyncStatusRowProps) {
  const { t } = useTranslation();
  const synced = status === SyncDisplayStatus.Idle && lastSuccess !== null;

  return (
    <p className="sync-status-row" data-state={synced ? 'synced' : status}>
      {synced && <Icon name={IconName.Check} />}
      {synced
        ? t('syncStatusSynced', { time: relativeTime(lastSuccess, now, locale) })
        : t(SYNC_STATUS_LABELS[status])}
    </p>
  );
}
