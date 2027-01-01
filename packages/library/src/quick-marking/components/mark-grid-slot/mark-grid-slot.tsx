import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MarkSubjectKind } from '@filecab/contracts';
import { useInterfacePreferences } from '../../../hooks/use-interface-preferences';
import { useWorkspace } from '../../../hooks/use-workspace';
import { gridItem, latestSkip } from '../../domain/session-views';
import { MarkGridPage } from '../mark-grid-page/mark-grid-page';
import { useMarkGridLayout } from '../mark-grid-page/use-mark-grid-layout';
import type { MarkGridSlotProps } from './model-mark-grid-slot';

/**
 * Shows the batch that holds the anchor item. Next skips the unanswered items of the batch and
 * opens the next one.
 */
export function MarkGridSlot({
  engine,
  titles,
  actions,
  anchorKey,
  focusFirst,
  onAnchor,
  onOpenTitle,
  onOpenGroup,
  onUndo,
  onEnd,
}: MarkGridSlotProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const { columns, size } = useMarkGridLayout();
  // The first item of the last bulk skip, until its message is closed.
  const [skippedKey, setSkippedKey] = useState<string | null>(null);
  const { toast } = useWorkspace();
  const items = engine.snapshot.items;
  const index = Math.max(
    0,
    items.findIndex((item) => item.key === anchorKey),
  );
  const start = index - (index % size);
  const page = items.slice(start, start + size);
  const keys = page.map((item) => item.key);
  const tiles = page.map((item) => gridItem(engine, item, titles, locale, t('Untitled')));
  // Undefined on the last batch.
  const following = items[start + size];
  const skippable = engine.skippableKeys(keys).length;
  // A newer or a running action ends the message, so its Undo never reverses another action.
  const skip = items.some((item) => engine.isPending(item.key))
    ? null
    : latestSkip(engine.snapshot);
  const open = (key: string) => {
    const group = items.some(
      (item) => item.key === key && item.subjectKind === MarkSubjectKind.Franchise,
    );

    if (group) onOpenGroup(key);
    else onOpenTitle(key);
  };
  const next = async () => {
    // The Undo of the last message must not reverse the skip that starts now.
    setSkippedKey(null);

    try {
      const count = skippable > 0 ? await actions.skip(keys) : 0;

      setSkippedKey(count > 0 ? (latestSkip(engine.snapshot)?.firstKey ?? null) : null);
    } catch {
      toast(t('quickMarkingPageSaveFailed'), true);

      return;
    }

    if (following) onAnchor(following.key);
    else onEnd();
  };

  return (
    <MarkGridPage
      items={tiles}
      columns={columns}
      onMark={actions.seen}
      onClear={actions.clear}
      onOpen={open}
      onRetry={actions.retry}
      onWantToWatch={actions.wantToWatch}
      onStatus={actions.setStatus}
      onNotSeen={actions.notSeen}
      onDontRemember={actions.unsure}
      answered={tiles.filter((tile) => tile.outcome.resolved).length}
      skipCount={skippable}
      focusFirst={focusFirst}
      notice={
        skip && skip.firstKey === skippedKey
          ? {
              skippedCount: skip.count,
              onUndo: () => {
                setSkippedKey(null);
                onUndo(skip.firstKey);
              },
              onClose: () => setSkippedKey(null),
            }
          : null
      }
      onNext={() => void next()}
    />
  );
}
