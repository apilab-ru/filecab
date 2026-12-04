import { useTranslation } from 'react-i18next';
import { Button, Icon, IconName } from '@filecab/ui';
import type { FiltersButtonProps } from './model-filters-button';
import './filters-button.scss';

/** Shows the Filters button of a toolbar with the number of active filter groups. */
export function FiltersButton({ active, onOpen }: FiltersButtonProps) {
  const { t } = useTranslation();

  return (
    <Button
      className="library-browser__icon-action filters-button"
      aria-label={t('filters')}
      aria-pressed={active > 0}
      aria-haspopup="dialog"
      onClick={onOpen}
    >
      <Icon name={IconName.Filters} />
      <span className="filters-button__label">{t('filters')}</span>
      {active > 0 && (
        <span className="filters-button__badge" aria-hidden="true">
          {active}
        </span>
      )}
    </Button>
  );
}
