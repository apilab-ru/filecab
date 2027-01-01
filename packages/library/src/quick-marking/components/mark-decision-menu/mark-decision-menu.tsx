import { Status } from '@filecab/contracts';
import { useTranslation } from 'react-i18next';
import { Icon, IconName, Menu } from '@filecab/ui';
import type { MarkDecisionMenuProps, MarkMenuStatus } from './model-mark-decision-menu';
import './mark-decision-menu.scss';

/** The statuses of the menu, in their order. */
const MARK_MENU_STATUSES: readonly MarkMenuStatus[] = [Status.Process, Status.Drop];

/** The overflow button with the library statuses, Not seen and Don't remember. */
export function MarkDecisionMenu({
  label,
  opensUp = false,
  disabled,
  className = '',
  onWantToWatch,
  onStatus,
  onNotSeen,
  onDontRemember,
}: MarkDecisionMenuProps) {
  const { t } = useTranslation();

  return (
    <Menu
      aria-label={label}
      label={label}
      side={opensUp ? 'top' : 'bottom'}
      disabled={disabled}
      triggerClassName={`mark-decision-menu ${className}`}
      items={[
        { id: 'want-to-watch', label: t('quickMarkingGridWantToWatch'), onSelect: onWantToWatch },
        ...(onStatus
          ? MARK_MENU_STATUSES.map((status) => ({
              id: status,
              label: t(status),
              onSelect: () => onStatus(status),
            }))
          : []),
        { id: 'not-seen', label: t('quickMarkingGridNotSeen'), onSelect: onNotSeen },
        { id: 'dont-remember', label: t('quickMarkingGridDontRemember'), onSelect: onDontRemember },
      ]}
    >
      <Icon name={IconName.More} />
    </Menu>
  );
}
