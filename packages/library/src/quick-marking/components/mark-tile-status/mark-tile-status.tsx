import { MarkDecisionKind, Status } from '@filecab/contracts';
import { useTranslation } from 'react-i18next';
import { Icon, IconName, Menu } from '@filecab/ui';
import { MARK_DECISION_LABEL_KEYS } from '../../models/mark-labels';
import { MARK_TILE_MENU_STATUSES, type MarkTileStatusProps } from './model-mark-tile-status';
import './mark-tile-status.scss';

/** Shows the current Grid status and opens the decision menu on hover or activation. */
export function MarkTileStatus({
  id,
  name,
  item,
  onClear,
  onOpen,
  onWantToWatch,
  onStatus,
  onNotSeen,
  onDontRemember,
}: MarkTileStatusProps) {
  const { t } = useTranslation();
  const { key, catalogId, group, series, outcome, pending, markedHere } = item;
  const status = group ? null : outcome.statuses[catalogId];
  const decision = outcome.decision;
  const tone = status ?? decision ?? 'none';
  const label = t('quickMarkingGridMoreFor', { title: name });
  const hasGroupEntries = group && Object.keys(outcome.statuses).length > 0;
  let statusText: string = t('No status');

  if (hasGroupEntries && series) {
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
      aria-label={label}
      label={label}
      align="start"
      openOnHover
      disabled={pending}
      triggerClassName={`mark-tile-status mark-tile-status--${tone}`}
      popupClassName="mark-tile-status__popup"
      items={[
        {
          id: 'none',
          label: t('No status'),
          checked: tone === 'none' && !hasGroupEntries,
          disabled: !markedHere || hasGroupEntries,
          onSelect: () => onClear(key),
        },
        ...(group
          ? [
              {
                id: 'choose',
                label: t('quickMarkingGridSeen'),
                onSelect: () => onOpen(key),
              },
              {
                id: Status.Planned,
                label: t(Status.Planned),
                className: `mark-tile-status__option--${Status.Planned}`,
                onSelect: () => onWantToWatch(key),
              },
            ]
          : MARK_TILE_MENU_STATUSES.map((value) => ({
              id: value,
              label: t(value),
              className: `mark-tile-status__option--${value}`,
              checked: status === value,
              onSelect: () => {
                if (status !== value) onStatus(key, value);
              },
            }))),
        {
          id: MarkDecisionKind.Skipped,
          label: t('quickMarkingGridNotSeen'),
          className: 'mark-tile-status__option--skipped',
          checked: decision === MarkDecisionKind.Skipped,
          onSelect: () => onNotSeen(key),
        },
        {
          id: MarkDecisionKind.Unsure,
          label: t('quickMarkingGridDontRemember'),
          className: 'mark-tile-status__option--unsure',
          checked: decision === MarkDecisionKind.Unsure,
          onSelect: () => onDontRemember(key),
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
