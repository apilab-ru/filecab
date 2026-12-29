import { IconName } from '@filecab/ui';
import { useTranslation } from 'react-i18next';
import { ResultsNoticeTone } from '../../../components/results-notice/model-results-notice';
import { ResultsNotice } from '../../../components/results-notice/results-notice';
import { markNextLabel } from '../../models/mark-next-label';
import { MarkExhaustedScope, type MarkExhaustedProps } from './model-mark-exhausted';

/** Maps the exhausted scope to its heading. */
const EXHAUSTED_TITLE_KEYS = {
  [MarkExhaustedScope.Period]: 'quickMarkingStatePeriodExhausted',
  [MarkExhaustedScope.Category]: 'quickMarkingStateCategoryExhausted',
} as const;

/** Tells that no titles are left, with the next period or category and Open library. */
export function MarkExhausted({ scope, marked, next, onNext, onOpenLibrary }: MarkExhaustedProps) {
  const { t } = useTranslation();
  const openLibrary = {
    icon: IconName.Library,
    label: t('quickMarkingSummaryOpenLibrary'),
    onClick: onOpenLibrary,
  };
  const nextAction = next && {
    icon: IconName.Forward,
    label: markNextLabel(t, next),
    onClick: onNext,
  };

  return (
    <ResultsNotice
      role="status"
      icon={IconName.Check}
      tone={ResultsNoticeTone.Accent}
      title={t(EXHAUSTED_TITLE_KEYS[scope])}
      text={t('quickMarkingStateMarked', { count: marked })}
      action={nextAction ?? openLibrary}
      secondaryAction={nextAction ? openLibrary : undefined}
    />
  );
}
