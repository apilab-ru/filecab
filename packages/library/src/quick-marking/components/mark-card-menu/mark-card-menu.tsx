import { Icon, IconName, Menu } from '@filecab/ui';
import { useTranslation } from 'react-i18next';
import type { MarkCardMenuProps } from './model-mark-card-menu';
import './mark-card-menu.scss';

/**
 * Shows the overflow button of a Cards row and its menu with every action of the row. It is the
 * tap and keyboard equivalent of the swipes.
 */
export function MarkCardMenu({ name, items }: MarkCardMenuProps) {
  const { t } = useTranslation();

  return (
    <Menu
      aria-label={t('quickMarkingCardsMenuOf', { name })}
      label={name}
      items={items}
      triggerClassName="mark-card-menu__trigger"
      closeOnScroll
    >
      <Icon name={IconName.More} />
    </Menu>
  );
}
