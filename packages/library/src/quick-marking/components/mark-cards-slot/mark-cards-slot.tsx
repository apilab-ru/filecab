import { useState } from 'react';
import { useInterfacePreferences } from '../../../hooks/use-interface-preferences';
import { cardData } from '../../domain/session-views';
import { MarkCardsFeed } from '../mark-cards-feed/mark-cards-feed';
import { MARK_SWIPE_HINT_ID } from '../../models/mark-hints';
import type { MarkCardsSlotProps } from './model-mark-cards-slot';

/** Shows the session as the Cards feed and keeps the first-use hint on the device. */
export function MarkCardsSlot({
  engine,
  titles,
  actions,
  anchor,
  skippableCount,
  onRate,
  onOpenTitle,
  onOpenGroup,
  onFinish,
}: MarkCardsSlotProps) {
  const { loaded, isHintDismissed, dismissHint } = useInterfacePreferences();
  const [skipped, setSkipped] = useState<number | null>(null);
  const items = engine.snapshot.items;
  const keys = items.map((item) => item.key);
  const progress = engine.progress();

  return (
    <MarkCardsFeed
      items={items}
      cardOf={(item) => cardData(engine, item, titles)}
      hint={loaded && !isHintDismissed(MARK_SWIPE_HINT_ID)}
      onDismissHint={() => dismissHint(MARK_SWIPE_HINT_ID)}
      anchor={anchor}
      answered={progress.answered}
      total={progress.total}
      skippableCount={skippableCount}
      failedCount={engine.snapshot.state.failedKeys.length}
      skippedCount={skipped}
      onSkipRemaining={() => void actions.skip(keys).then(setSkipped)}
      onFinish={onFinish}
      onSeen={actions.seen}
      onRate={onRate}
      onWantToWatch={actions.wantToWatch}
      onNotSeen={actions.notSeen}
      onUnsure={actions.unsure}
      onClear={actions.clear}
      onOpenDetails={onOpenTitle}
      onOpenGroup={onOpenGroup}
      onRetry={actions.retry}
    />
  );
}
