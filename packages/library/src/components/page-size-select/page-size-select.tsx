import { useTranslation } from 'react-i18next';
import { Select } from '@filecab/ui';
import '../../styles/library-browser-shared.scss';
import '../../styles/library-pagination.scss';
import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import type { PageSizeSelectProps } from './model-page-size-select';

/** Renders the Per page select of a pagination panel. */
export function PageSizeSelect({ size, options, disabled, onChange }: PageSizeSelectProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const numberFormat = new Intl.NumberFormat(locale);

  return (
    <label className="library-browser__ordering library-browser__page-size">
      <span>{t('perPage')}</span>
      <Select<string | null>
        className="library-browser__select"
        aria-label={t('perPage')}
        value={String(size)}
        disabled={disabled}
        onValueChange={(value) => {
          if (value !== null) onChange(Number(value));
        }}
        options={options.map((option) => ({
          value: String(option),
          label: numberFormat.format(option),
        }))}
      />
    </label>
  );
}
