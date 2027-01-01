import { IconName } from '@filecab/ui';
import { useTranslation } from 'react-i18next';
import { ResultsNoticeTone } from '../../../components/results-notice/model-results-notice';
import { ResultsNotice } from '../../../components/results-notice/results-notice';
import { MarkRetryKind, type MarkRetryNoticeProps } from './model-mark-retry-notice';

/** The notice of each kind. */
const MARK_RETRY_NOTICES = {
  [MarkRetryKind.Failed]: {
    role: 'alert',
    icon: IconName.Alert,
    tone: ResultsNoticeTone.Danger,
    title: 'loadErrorTitle',
    text: 'loadErrorText',
    action: 'refresh',
  },
  [MarkRetryKind.Offline]: {
    role: 'status',
    icon: IconName.Offline,
    tone: ResultsNoticeTone.Accent,
    title: 'quickMarkingStateOfflineTitle',
    text: 'quickMarkingStateOfflineText',
    action: 'retry',
  },
} as const;

/** Shows that the titles did not load, with a button that loads them again. */
export function MarkRetryNotice({ kind, onRetry }: MarkRetryNoticeProps) {
  const { t } = useTranslation();
  const { role, icon, tone, title, text, action } = MARK_RETRY_NOTICES[kind];

  return (
    <ResultsNotice
      role={role}
      icon={icon}
      tone={tone}
      title={t(title)}
      text={t(text)}
      action={{ icon: IconName.Refresh, label: t(action), onClick: onRetry }}
    />
  );
}
