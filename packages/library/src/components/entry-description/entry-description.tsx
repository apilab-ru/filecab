import { useId } from 'react';
import { descriptionFor } from '@filecab/contracts';
import { useTranslation } from 'react-i18next';
import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import type { EntryDescriptionProps } from './model-entry-description';
import './entry-description.scss';

/** Shows the catalog description in the interface language as read-only text. */
export function EntryDescription({ snapshot }: EntryDescriptionProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const labelId = useId();
  // The comment has its own field, so only a catalog description shows here.
  const description = descriptionFor(snapshot, locale, '', '');

  if (description.origin !== 'catalog') return null;

  return (
    <section className="entry-description" aria-labelledby={labelId}>
      <span className="entry-description__label" id={labelId}>
        {t('Description')}
      </span>
      <p className="entry-description__text" lang={description.language ?? undefined}>
        {description.text}
      </p>
    </section>
  );
}
