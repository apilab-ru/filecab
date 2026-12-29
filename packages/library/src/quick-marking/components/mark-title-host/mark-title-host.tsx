import { useTranslation } from 'react-i18next';
import { emptySnapshot, titleFor } from '@filecab/contracts';
import { useInterfacePreferences } from '../../../hooks/use-interface-preferences';
import { originalTitleOf } from '../../domain/session-views';
import { MarkTitlePanel } from '../mark-title-panel/mark-title-panel';
import type { MarkTitleHostProps } from './model-mark-title-host';

/** Opens the title panel of one title with its localized names. */
export function MarkTitleHost({ snapshot, onClose, ...panel }: MarkTitleHostProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const shown = snapshot ?? emptySnapshot();
  const title = titleFor(shown, locale, t('Untitled')).text;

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
    />
  );
}
