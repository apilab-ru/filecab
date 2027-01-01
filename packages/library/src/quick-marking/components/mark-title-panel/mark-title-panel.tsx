import { descriptionFor } from '@filecab/contracts';
import { useTranslation } from 'react-i18next';
import { Button, ConfirmDialog, Icon, IconName } from '@filecab/ui';
import { DescriptionSource } from '../../../components/description-source/description-source';
import { StatusSelect } from '../../../components/status-select/status-select';
import { descriptionSourceFor } from '../../../domain/description-source';
import { useInterfacePreferences } from '../../../hooks/use-interface-preferences';
import { MarkArtwork } from '../mark-artwork/mark-artwork';
import { MarkDecisionMenu } from '../mark-decision-menu/mark-decision-menu';
import { MarkTitleFacts } from '../mark-title-facts/mark-title-facts';
import { MARK_FORMAT_LABEL_KEYS } from '../../models/mark-labels';
import type { MarkTitlePanelProps } from './model-mark-title-panel';
import { useSwipeDown } from './use-swipe-down';
import './mark-title-panel.scss';

/** Shows the title panel: a dialog on desktop and a sheet at the bottom on mobile. */
export function MarkTitlePanel({
  open,
  onOpenChange,
  snapshot,
  title,
  originalTitle,
  status,
  disabled,
  failed,
  onRetry,
  onSeen,
  onStatus,
  onWantToWatch,
  onNotSeen,
  onDontRemember,
}: MarkTitlePanelProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const swipe = useSwipeDown(() => onOpenChange(false));
  const description = descriptionFor(snapshot, locale, '', t('noDescription'));
  const line = [
    snapshot.year,
    snapshot.format ? t(MARK_FORMAT_LABEL_KEYS[snapshot.format]) : null,
  ].filter(Boolean);

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      className="mark-title-panel"
      title={title}
      focusPopup
      headerActions={
        <button
          type="button"
          className="mark-title-panel__close"
          aria-label={t('close')}
          onClick={() => onOpenChange(false)}
        >
          <Icon name={IconName.Close} />
        </button>
      }
    >
      <div className="mark-title-panel__summary" {...swipe}>
        <div className="mark-title-panel__poster">
          <MarkArtwork snapshot={snapshot} title={title} />
        </div>
        {originalTitle && <p className="mark-title-panel__original">{originalTitle}</p>}
        <p className="mark-title-panel__line">{line.join(' · ')}</p>
      </div>
      <MarkTitleFacts snapshot={snapshot} />
      <div className="mark-title-panel__description">
        <p className="mark-title-panel__text" lang={description.language ?? undefined}>
          {description.text}
        </p>
        <DescriptionSource source={descriptionSourceFor(snapshot, description)} />
      </div>
      {failed && (
        <p className="mark-title-panel__error" role="alert">
          {t('quickMarkingGridSaveFailed')}
          <Button onClick={onRetry}>{t('retry')}</Button>
        </p>
      )}
      <div className="mark-title-panel__actions">
        <Button
          className="fc-button--primary mark-title-panel__seen"
          disabled={disabled}
          onClick={onSeen}
        >
          <Icon name={IconName.Check} />
          {t('quickMarkingGridSeen')}
        </Button>
        <StatusSelect
          allowNone
          className="mark-title-panel__status"
          value={status}
          disabled={disabled}
          onChange={onStatus}
        />
        <MarkDecisionMenu
          opensUp
          label={t('quickMarkingGridMore')}
          disabled={disabled}
          onWantToWatch={onWantToWatch}
          onStatus={onStatus}
          onNotSeen={onNotSeen}
          onDontRemember={onDontRemember}
        />
      </div>
    </ConfirmDialog>
  );
}
