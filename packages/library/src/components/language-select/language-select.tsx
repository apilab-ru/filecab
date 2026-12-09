import { useTranslation } from 'react-i18next';
import { Select } from '@filecab/ui';
import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import '../../styles/interface-controls.scss';

/** The interface languages, each named in its own language. */
const LANGUAGE_OPTIONS = [
  { value: 'en', label: 'English' },
  { value: 'ru', label: 'Русский' },
];

/** Selects the interface language. */
export function LanguageSelect() {
  const { t } = useTranslation();
  const { locale, setLocale } = useInterfacePreferences();

  return (
    <Select
      className="interface-select"
      aria-label={t('language')}
      placeholder={t('language')}
      value={locale}
      onValueChange={setLocale}
      options={LANGUAGE_OPTIONS}
    />
  );
}
