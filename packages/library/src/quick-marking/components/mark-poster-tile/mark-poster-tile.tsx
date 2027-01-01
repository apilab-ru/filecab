import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon, IconName, Tooltip } from '@filecab/ui';
import { markCardName } from '../../domain/session-views';
import { MarkArtwork } from '../mark-artwork/mark-artwork';
import { MarkTileOverlay } from '../mark-tile-overlay/mark-tile-overlay';
import { MarkTileStatus } from '../mark-tile-status/mark-tile-status';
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
 * decision menu, then the title and the year. A tooltip shows the full text of a cut title.
 */
export function MarkPosterTile({
  item,
  onMark,
  onClear,
  onOpen,
  onRetry,
  onWantToWatch,
  onStatus,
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
  const toggle = tap === MarkTileTap.Mark || tap === MarkTileTap.Clear;
  const hasGroupEntries = item.group && Object.keys(item.outcome.statuses).length > 0;
  const showOverlay = !item.pending && state === MarkTileState.Unanswered;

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
          {(state === MarkTileState.Seen || state === MarkTileState.NotSeen) && (
            <span className="mark-poster-tile__mark" aria-hidden="true">
              <Icon name={state === MarkTileState.Seen ? IconName.Check : IconName.Close} />
            </span>
          )}
          {state === MarkTileState.Failed && (
            <span className="mark-poster-tile__retry">
              <Icon name={IconName.Refresh} />
              {t('quickMarkingGridTapToRetry')}
            </span>
          )}
        </button>
        {showOverlay && (
          <MarkTileOverlay
            onSeen={() => actions[tap]?.(item.key)}
            onNotSeen={() => onNotSeen(item.key)}
            onOpen={() => onOpen(item.key)}
          />
        )}
        <MarkTileStatus
          id={badgeId}
          name={name}
          className="mark-poster-tile__status"
          status={item.group ? null : (item.outcome.statuses[item.catalogId] ?? null)}
          decision={item.outcome.decision}
          group={item.group}
          series={hasGroupEntries ? item.series : null}
          clearable={item.markedHere}
          disabled={item.pending}
          onClear={() => onClear(item.key)}
          onChoose={() => onOpen(item.key)}
          onWantToWatch={() => onWantToWatch(item.key)}
          onStatus={(status) => onStatus(item.key, status)}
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
      <Tooltip trigger={<span className="mark-poster-tile__title">{item.title}</span>}>
        {item.title}
      </Tooltip>
      {item.year !== null && <span className="mark-poster-tile__year">{item.year}</span>}
    </li>
  );
}
