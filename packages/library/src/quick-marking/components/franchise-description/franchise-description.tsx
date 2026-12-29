import { useState } from 'react';
import { descriptionFor } from '@filecab/contracts';
import { useTranslation } from 'react-i18next';
import { descriptionSourceFor } from '../../../domain/description-source';
import { useInterfacePreferences } from '../../../hooks/use-interface-preferences';
import { DescriptionSource } from '../../../components/description-source/description-source';
import type { FranchiseDescriptionProps } from './model-franchise-description';
import './franchise-description.scss';

/** Shows the main description, shortened until More, with its source line. */
export function FranchiseDescription({ snapshot }: FranchiseDescriptionProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const [expanded, setExpanded] = useState(false);
  const description = descriptionFor(snapshot, locale, '', t('noDescription'));

  return (
    <div className="franchise-description">
      <p
        className="franchise-description__text"
        data-expanded={expanded}
        lang={description.language ?? undefined}
      >
        {description.text}
      </p>
      {description.origin === 'catalog' && (
        <button
          type="button"
          className="franchise-description__more"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {t(expanded ? 'quickMarkingGroupLess' : 'quickMarkingGroupMore')}
        </button>
      )}
      <DescriptionSource source={descriptionSourceFor(snapshot, description)} />
    </div>
  );
}
