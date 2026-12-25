import { useTranslation } from 'react-i18next';
import { descriptionSourceLine } from '../../domain/description-source';
import type { DescriptionSourceProps } from './model-description-source';
import './description-source.scss';

/** Shows the source of the shown description, linked to its article when the URL is HTTPS. */
export function DescriptionSource({ source }: DescriptionSourceProps) {
  const { t } = useTranslation();
  const line = descriptionSourceLine(source);

  if (!line) return null;

  const text = t(line.labelKey);

  return (
    <p className="description-source">
      {line.href ? (
        <a
          className="description-source__link"
          href={line.href}
          target="_blank"
          rel="noopener noreferrer"
        >
          {text}
        </a>
      ) : (
        text
      )}
    </p>
  );
}
