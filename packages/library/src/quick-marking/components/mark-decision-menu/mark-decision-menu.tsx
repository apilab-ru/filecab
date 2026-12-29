import { useTranslation } from 'react-i18next';
import { Icon, IconName, Menu } from '@filecab/ui';
import type { MarkDecisionMenuProps } from './model-mark-decision-menu';
import './mark-decision-menu.scss';

/** The overflow button with Want to watch, Not seen and Don't remember. */
export function MarkDecisionMenu({
  label,
  opensUp = false,
  disabled,
  className = '',
  onWantToWatch,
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
        { id: 'not-seen', label: t('quickMarkingGridNotSeen'), onSelect: onNotSeen },
        { id: 'dont-remember', label: t('quickMarkingGridDontRemember'), onSelect: onDontRemember },
      ]}
    >
      <Icon name={IconName.More} />
    </Menu>
  );
}
