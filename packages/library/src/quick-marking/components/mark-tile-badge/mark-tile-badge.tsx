import { useTranslation } from 'react-i18next';
import { tileBadge, type MarkTileBadgeProps } from './model-mark-tile-badge';
import '../../../components/library-card/library-card.scss';
import './mark-tile-badge.scss';

/** Shows the decision of a tile as text, with the status badge of the library card. */
export function MarkTileBadge({ id, item }: MarkTileBadgeProps) {
  const { t } = useTranslation();
  const badge = tileBadge(item, t);

  if (!badge) return null;

  const tone = badge.tone ? ` library-card__status-text--${badge.tone}` : '';

  return (
    <span className={`library-card__status-text mark-tile-badge${tone}`} id={id}>
      {badge.text}
    </span>
  );
}
