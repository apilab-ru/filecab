import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon, IconName } from '@filecab/ui';
import { markCardName } from '../../domain/session-views';
import { MarkArtwork } from '../mark-artwork/mark-artwork';
import { MarkDecisionMenu } from '../mark-decision-menu/mark-decision-menu';
import { MarkTileBadge } from '../mark-tile-badge/mark-tile-badge';
import {
  MarkTileState,
  MarkTileTap,
  markTileState,
  markTileTap,
  type MarkPosterTileProps,
} from './model-mark-poster-tile';
import { useLongPress } from './use-long-press';
import './mark-poster-tile.scss';

/**
 * Shows one Grid item: the poster as the main button, with sibling buttons for Details and the
 * decision menu, then the title and the year.
 */
export function MarkPosterTile({
  item,
  onMark,
  onClear,
  onOpen,
  onRetry,
  onWantToWatch,
  onNotSeen,
  onDontRemember,
}: MarkPosterTileProps) {
  const { t } = useTranslation();
  const badgeId = useId();
  const state = markTileState(item);
  const tap = markTileTap(item);
  const name = markCardName(item.title, item.year);
  const actions = {
    [MarkTileTap.Mark]: onMark,
    [MarkTileTap.Clear]: onClear,
    [MarkTileTap.Open]: onOpen,
    [MarkTileTap.Retry]: onRetry,
    [MarkTileTap.None]: undefined,
  };
  const press = useLongPress(
    () => onOpen(item.key),
    () => actions[tap]?.(item.key),
  );
  // Only a tap that changes the mark back and forth is a toggle.
  const toggle = !item.group && (tap === MarkTileTap.Mark || tap === MarkTileTap.Clear);

  return (
    <li className="mark-poster-tile" data-key={item.key} data-state={state}>
      <div className="mark-poster-tile__frame">
        <button
          type="button"
          className="mark-poster-tile__main"
          aria-label={name}
          aria-describedby={badgeId}
          aria-pressed={toggle ? tap === MarkTileTap.Clear : undefined}
          aria-busy={item.pending || undefined}
          {...press}
        >
          <MarkArtwork snapshot={item.snapshot} title={item.title} />
          {state === MarkTileState.Seen && (
            <span className="mark-poster-tile__check" aria-hidden="true">
              <Icon name={IconName.Check} />
            </span>
          )}
          {state === MarkTileState.Failed && (
            <span className="mark-poster-tile__retry">
              <Icon name={IconName.Refresh} />
              {t('quickMarkingGridTapToRetry')}
            </span>
          )}
        </button>
        <MarkTileBadge id={badgeId} item={item} />
        <MarkDecisionMenu
          className="mark-poster-tile__menu"
          label={t('quickMarkingGridMoreFor', { title: name })}
          disabled={item.pending}
          onWantToWatch={() => onWantToWatch(item.key)}
          onNotSeen={() => onNotSeen(item.key)}
          onDontRemember={() => onDontRemember(item.key)}
        />
        <button
          type="button"
          className="mark-poster-tile__details"
          aria-label={t('quickMarkingGridDetailsFor', { title: name })}
          onClick={() => onOpen(item.key)}
        >
          <span aria-hidden="true">i</span>
        </button>
      </div>
      <span className="mark-poster-tile__title">{item.title}</span>
      {item.year !== null && <span className="mark-poster-tile__year">{item.year}</span>}
    </li>
  );
}
