import './sample-libraries.scss';

import { useTranslation } from '@filecab/library';
import { Icon, IconName } from '@filecab/ui';
import { SAMPLE_LIBRARIES } from './model-sample-libraries';

/** Shows sample public libraries. They are an illustration: no links and no requests. */
export function SampleLibraries() {
  const { t } = useTranslation();

  return (
    <ul className="sample-libraries" aria-label={t('homeExamples')}>
      {SAMPLE_LIBRARIES.map(({ username, titles, color }) => (
        <li className="sample-libraries__item" key={username}>
          <span
            className="sample-libraries__avatar"
            style={{ background: color }}
            aria-hidden="true"
          >
            {username[0].toUpperCase()}
          </span>
          <span className="sample-libraries__text">
            <span className="sample-libraries__name">{username}</span>
            <span className="sample-libraries__count">{t('titleTotal', { count: titles })}</span>
          </span>
          <Icon name={IconName.Forward} />
        </li>
      ))}
    </ul>
  );
}
