import { useTranslation } from 'react-i18next';
import { Icon, IconName } from '@filecab/ui';
import { useLongPress } from '../mark-poster-tile/use-long-press';
import type { MarkTileOverlayProps } from './model-mark-tile-overlay';
import './mark-tile-overlay.scss';

/** Shows both quick decisions over the poster for a mouse pointer. */
export function MarkTileOverlay({ onSeen, onNotSeen, onOpen }: MarkTileOverlayProps) {
  const { t } = useTranslation();
  const seen = useLongPress(onOpen, onSeen);
  const notSeen = useLongPress(onOpen, onNotSeen);

  return (
    <div className="mark-tile-overlay">
      <button
        type="button"
        tabIndex={-1}
        className="mark-tile-overlay__action mark-tile-overlay__action--seen"
        {...seen}
      >
        <span className="mark-tile-overlay__icon">
          <Icon name={IconName.Check} />
        </span>
        {t('quickMarkingGridSeen')}
      </button>
      <button
        type="button"
        tabIndex={-1}
        className="mark-tile-overlay__action mark-tile-overlay__action--not-seen"
        {...notSeen}
      >
        <span className="mark-tile-overlay__icon">
          <Icon name={IconName.Close} />
        </span>
        {t('quickMarkingGridNotSeen')}
      </button>
    </div>
  );
}
