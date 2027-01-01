import { useTranslation } from 'react-i18next';
import { emptySnapshot, titleFor } from '@filecab/contracts';
import { useInterfacePreferences } from '../../../hooks/use-interface-preferences';
import { originalTitleOf } from '../../domain/session-views';
import { MarkTitlePanel } from '../mark-title-panel/mark-title-panel';
import type { MarkTitleHostProps } from './model-mark-title-host';

/**
 * Opens the title panel of one title with its localized names. Each choice closes the panel, and
 * the item behind it shows the result.
 */
export function MarkTitleHost({
  snapshot,
  onClose,
  onRetry,
  onSeen,
  onStatus,
  onWantToWatch,
  onNotSeen,
  onDontRemember,
  ...panel
}: MarkTitleHostProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const shown = snapshot ?? emptySnapshot();
  const title = titleFor(shown, locale, t('Untitled')).text;
  /** Runs a choice, then closes the panel. */
  const choose = (choice: () => void) => () => {
    choice();
    onClose();
  };

  return (
    <MarkTitlePanel
      {...panel}
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      snapshot={shown}
      title={title}
      originalTitle={originalTitleOf(shown, title)}
      onRetry={choose(onRetry)}
      onSeen={choose(onSeen)}
      onStatus={(status) => choose(() => onStatus(status))()}
      onWantToWatch={choose(onWantToWatch)}
      onNotSeen={choose(onNotSeen)}
      onDontRemember={choose(onDontRemember)}
    />
  );
}
