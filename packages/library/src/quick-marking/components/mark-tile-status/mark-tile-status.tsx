import { MarkDecisionKind, Status } from '@filecab/contracts';
import { useTranslation } from 'react-i18next';
import { Icon, IconName, Menu } from '@filecab/ui';
import { MARK_DECISION_LABEL_KEYS } from '../../models/mark-labels';
import { MARK_TILE_MENU_STATUSES, type MarkTileStatusProps } from './model-mark-tile-status';
import './mark-tile-status.scss';

/**
 * Shows the current status as a pill and opens the decision menu on hover or activation. The Grid
 * tile and the title panel use it.
 */
export function MarkTileStatus({
  id,
  name,
  status,
  decision,
  group = false,
  series = null,
  clearable,
  disabled,
  className = '',
  onClear,
  onChoose,
  onWantToWatch,
  onStatus,
  onNotSeen,
  onDontRemember,
}: MarkTileStatusProps) {
  const { t } = useTranslation();
  const tone = status ?? decision ?? 'none';
  const label = t('quickMarkingGridMoreFor', { title: name });
  let statusText: string = t('No status');

  if (series) {
    statusText = t('quickMarkingGridSeriesCount', {
      selected: series.selected,
      count: series.total,
    });
  } else if (status) {
    statusText = t(status);
  } else if (decision) {
    statusText = t(MARK_DECISION_LABEL_KEYS[decision]);
  }

  return (
    <Menu
      aria-label={`${statusText}. ${label}`}
      label={label}
      align="start"
      openOnHover
      disabled={disabled}
      triggerClassName={`mark-tile-status mark-tile-status--${tone} ${className}`}
      popupClassName="mark-tile-status__popup"
      items={[
        {
          id: 'none',
          label: t('No status'),
          checked: tone === 'none' && !series,
          disabled: !clearable || series !== null,
          onSelect: onClear,
        },
        ...(group
          ? [
              {
                id: 'choose',
                label: t('quickMarkingGridSeen'),
                onSelect: () => onChoose?.(),
              },
              {
                id: Status.Planned,
                label: t(Status.Planned),
                className: `mark-tile-status__option--${Status.Planned}`,
                onSelect: () => onWantToWatch?.(),
              },
            ]
          : MARK_TILE_MENU_STATUSES.map((value) => ({
              id: value,
              label: t(value),
              className: `mark-tile-status__option--${value}`,
              checked: status === value,
              onSelect: () => {
                if (status !== value) onStatus(value);
              },
            }))),
        {
          id: MarkDecisionKind.Skipped,
          label: t('quickMarkingGridNotSeen'),
          className: 'mark-tile-status__option--skipped',
          checked: decision === MarkDecisionKind.Skipped,
          onSelect: onNotSeen,
        },
        {
          id: MarkDecisionKind.Unsure,
          label: t('quickMarkingGridDontRemember'),
          className: 'mark-tile-status__option--unsure',
          checked: decision === MarkDecisionKind.Unsure,
          onSelect: onDontRemember,
        },
      ]}
    >
      <span className="mark-tile-status__label" id={id}>
        {statusText}
      </span>
      <Icon name={IconName.Down} />
    </Menu>
  );
}
