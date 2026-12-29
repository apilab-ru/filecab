import { useTranslation } from 'react-i18next';
import { Button } from '@filecab/ui';
import type { MessageKey } from '../../../models/message-key';
import { MarkView } from '../../models/mark-page-model';
import type { MarkViewSwitchProps } from './model-mark-view-switch';
import './mark-view-switch.scss';

const VIEW_LABELS = {
  [MarkView.Grid]: 'quickMarkingPageViewGrid',
  [MarkView.Cards]: 'quickMarkingPageViewCards',
} as const satisfies Record<MarkView, MessageKey>;

/** Switches the mobile layout between Grid and Cards. */
export function MarkViewSwitch({ view, onChange }: MarkViewSwitchProps) {
  const { t } = useTranslation();

  return (
    <div className="mark-view-switch" role="group" aria-label={t('quickMarkingPageView')}>
      {Object.values(MarkView).map((option) => (
        <Button
          key={option}
          className="mark-view-switch__option"
          aria-pressed={view === option}
          onClick={() => onChange(option)}
        >
          {t(VIEW_LABELS[option])}
        </Button>
      ))}
    </div>
  );
}
