import { useTranslation } from 'react-i18next';
import { Button, ConfirmDialog } from '@filecab/ui';
import type { FilterSheetProps } from './model-filter-sheet';
import './filter-sheet.scss';

/**
 * Shows the "Filters & sort" panel of the library and the catalog. The full page shows it as a
 * dialog, the mobile layout as a sheet at the bottom of the screen.
 */
export function FilterSheet({
  open,
  onOpenChange,
  children,
  onReset,
  applyLabel,
  onApply,
  title,
}: FilterSheetProps) {
  const { t } = useTranslation();

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      className="filter-sheet"
      title={title ?? t('filtersAndSort')}
    >
      <div className="filter-sheet__body">{children}</div>
      <div className="filter-sheet__footer">
        <Button className="filter-sheet__reset" onClick={onReset}>
          {t('reset')}
        </Button>
        <Button className="fc-button--primary filter-sheet__apply" onClick={onApply}>
          {applyLabel}
        </Button>
      </div>
    </ConfirmDialog>
  );
}
