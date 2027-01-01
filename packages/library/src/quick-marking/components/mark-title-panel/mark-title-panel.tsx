import { descriptionFor } from '@filecab/contracts';
import { useTranslation } from 'react-i18next';
import { Button, ConfirmDialog, Icon, IconName } from '@filecab/ui';
import { DescriptionSource } from '../../../components/description-source/description-source';
import { descriptionSourceFor } from '../../../domain/description-source';
import { useInterfacePreferences } from '../../../hooks/use-interface-preferences';
import { markCardName } from '../../domain/session-views';
import { MarkArtwork } from '../mark-artwork/mark-artwork';
import { MarkTileStatus } from '../mark-tile-status/mark-tile-status';
import { MarkTitleFacts } from '../mark-title-facts/mark-title-facts';
import { MARK_FORMAT_LABEL_KEYS } from '../../models/mark-labels';
import type { MarkTitlePanelProps } from './model-mark-title-panel';
import { useSwipeDown } from './use-swipe-down';
import './mark-title-panel.scss';

/**
 * Shows the title panel: a dialog on desktop and a sheet at the bottom on mobile. The status menu is
 * in the header, and Seen and Not seen are at the bottom.
 */
export function MarkTitlePanel({
  open,
  onOpenChange,
  snapshot,
  title,
  originalTitle,
  status,
  decision,
  clearable,
  disabled,
  failed,
  onRetry,
  onSeen,
  onStatus,
  onClear,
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
      <div className="mark-title-panel__summary">
        {/* The swipe captures the pointer, so the status menu stays outside. */}
        <div className="mark-title-panel__swipe" {...swipe}>
          <div className="mark-title-panel__poster">
            <MarkArtwork snapshot={snapshot} title={title} />
          </div>
          {originalTitle && <p className="mark-title-panel__original">{originalTitle}</p>}
          <p className="mark-title-panel__line">{line.join(' · ')}</p>
        </div>
        <MarkTileStatus
          name={markCardName(title, snapshot.year)}
          status={status}
          decision={decision}
          clearable={clearable}
          disabled={disabled}
          onClear={onClear}
          onStatus={onStatus}
          onNotSeen={onNotSeen}
          onDontRemember={onDontRemember}
        />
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
          className="fc-button--primary mark-title-panel__action"
          disabled={disabled}
          onClick={onSeen}
        >
          <Icon name={IconName.Check} />
          {t('quickMarkingGridSeen')}
        </Button>
        <Button className="mark-title-panel__action" disabled={disabled} onClick={onNotSeen}>
          <Icon name={IconName.Close} />
          {t('quickMarkingGridNotSeen')}
        </Button>
      </div>
    </ConfirmDialog>
  );
}
