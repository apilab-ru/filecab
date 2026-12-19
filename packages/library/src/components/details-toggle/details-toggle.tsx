import { useTranslation } from 'react-i18next';
import type { DetailsToggleProps } from './model-details-toggle';
import './details-toggle.scss';

/** Opens and closes the details of a title card. */
export function DetailsToggle({ open, controls, onToggle, className, ref }: DetailsToggleProps) {
  const { t } = useTranslation();

  return (
    <button
      ref={ref}
      type="button"
      className={className ? `details-toggle ${className}` : 'details-toggle'}
      aria-label={t('details')}
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      onClick={onToggle}
    >
      <span aria-hidden="true">i</span>
    </button>
  );
}
