import { useTranslation } from 'react-i18next';
import { IconName } from '@filecab/ui';
import { ResultsNotice } from '../../../components/results-notice/results-notice';
import { ResultsNoticeTone } from '../../../components/results-notice/model-results-notice';
import { useAuth } from '../../../hooks/use-auth';
import { MarkAccess } from '../../models/mark-page-model';
import { MarkLoading } from '../mark-loading/mark-loading';
import { MarkLoadingView } from '../mark-loading/model-mark-loading';
import { MarkRetryNotice } from '../mark-retry-notice/mark-retry-notice';
import { MarkRetryKind } from '../mark-retry-notice/model-mark-retry-notice';
import type { MarkAccessNoticeProps } from './model-mark-access-notice';

/** Shows the shared loading, sign-in or failure state of the marking page. */
export function MarkAccessNotice({ access, onRetry, onSwitch }: MarkAccessNoticeProps) {
  const { t } = useTranslation();
  const { signIn } = useAuth();

  if (access === MarkAccess.Guest || access === MarkAccess.SignedOut) {
    const guest = access === MarkAccess.Guest;

    return (
      <ResultsNotice
        role="status"
        icon={IconName.User}
        tone={ResultsNoticeTone.Accent}
        title={guest ? t('quickMarkingPageGuestTitle') : t('quickMarkingPageSignInAgain')}
        text={guest ? t('quickMarkingPageGuestText') : t('signedOutText')}
        action={{
          icon: IconName.Google,
          label: t('quickMarkingPageSignInWithGoogle'),
          onClick: () => void signIn(),
        }}
      />
    );
  }

  if (access === MarkAccess.OtherAccount && onSwitch)
    return (
      <ResultsNotice
        role="status"
        icon={IconName.Swap}
        tone={ResultsNoticeTone.Accent}
        title={t('libraryOtherAccountTitle')}
        text={t('libraryOtherAccountText')}
        action={{ icon: IconName.Swap, label: t('syncSwitchLibrary'), onClick: onSwitch }}
      />
    );

  if (access === MarkAccess.Failed && onRetry) {
    return <MarkRetryNotice kind={MarkRetryKind.Failed} onRetry={onRetry} />;
  }

  return <MarkLoading view={MarkLoadingView.Grid} />;
}
