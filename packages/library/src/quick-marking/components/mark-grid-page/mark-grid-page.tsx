import { useEffect, useRef } from 'react';
import { MarkBatchBar } from '../mark-batch-bar/mark-batch-bar';
import { MarkGrid } from '../mark-grid/mark-grid';
import { MarkUndoNotice } from '../mark-undo-notice/mark-undo-notice';
import type { MarkGridPageProps } from './model-mark-grid-page';
import './mark-grid-page.scss';

/**
 * Shows one batch with its bar. Next does not skip rows that the owner has not reached: it scrolls
 * to them first. After Next, the focus moves to the first item of the next batch.
 */
export function MarkGridPage({
  answered,
  skipCount,
  focusFirst,
  notice,
  onNext,
  ...grid
}: MarkGridPageProps) {
  const end = useRef<HTMLDivElement>(null);
  const footer = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const revealed = useRef(false);
  // The first key of the batch that Next left. Empty when that batch was in the earlier session.
  const leftKey = useRef<string | null>(focusFirst ? '' : null);
  const firstKey = grid.items[0]?.key ?? null;

  useEffect(() => {
    revealed.current = false;

    if (leftKey.current === null || leftKey.current === firstKey) return;

    leftKey.current = null;
    page.current?.querySelector<HTMLElement>('.mark-poster-tile__main')?.focus();
  }, [firstKey]);

  /** Scrolls to unseen rows, or leaves the batch. */
  const next = () => {
    const endTop = end.current?.getBoundingClientRect().top ?? 0;
    const barTop = footer.current?.getBoundingClientRect().top ?? Infinity;

    if (!revealed.current && skipCount > 0 && endTop > barTop + 1) {
      // At the scroll limit, a sticky bar can still cover the end of the grid.
      revealed.current = true;
      end.current?.scrollIntoView({ block: 'center' });

      return;
    }

    leftKey.current = firstKey;
    onNext();
  };

  return (
    <div className="mark-grid-page" ref={page}>
      <MarkGrid {...grid} />
      <div ref={end} />
      <div className="mark-grid-page__footer" ref={footer}>
        {notice && <MarkUndoNotice {...notice} />}
        <MarkBatchBar
          answered={answered}
          total={grid.items.length}
          skipCount={skipCount}
          disabled={grid.items.some((item) => item.pending)}
          onNext={next}
        />
      </div>
    </div>
  );
}
