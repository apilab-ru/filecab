import { useTranslation } from 'react-i18next';
import { Button, Icon, IconName } from '@filecab/ui';
import type { MarkBatchBarProps } from './model-mark-batch-bar';
import './mark-batch-bar.scss';

/** Shows the answered count of the batch, the skip count and Next or Finish. */
export function MarkBatchBar({
  answered,
  total,
  skipCount,
  last,
  disabled,
  onNext,
}: MarkBatchBarProps) {
  const { t } = useTranslation();

  return (
    <div className="mark-batch-bar">
      <p className="mark-batch-bar__counts" aria-live="polite">
        <span className="mark-batch-bar__answered">
          {t('quickMarkingGridOnPage', { answered, total })}
        </span>
        {skipCount > 0 && (
          <span className="mark-batch-bar__skip">
            {t('quickMarkingGridWillBeSkipped', { count: skipCount })}
          </span>
        )}
      </p>
      <Button
        className="fc-button--primary mark-batch-bar__next"
        disabled={disabled}
        onClick={onNext}
      >
        {t(last ? 'quickMarkingGridFinish' : 'quickMarkingGridNext')}
        <Icon name={IconName.Forward} />
      </Button>
    </div>
  );
}
