import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { MarkDecisionKind, MarkSubjectKind, Status } from '@filecab/contracts';
import { useWorkspace } from '../../hooks/use-workspace';
import { MarkActionStatus, type MarkActionResult, type MarkSessionEngine } from '../session';
import { markResultMessageKey } from '../models/mark-result-messages';

/**
 * Runs the item actions of both views on the session. It shows a message for a conflict, a
 * protected entry and a failed write, keeps the failed action for Retry and opens the group panel
 * when a group needs a selection.
 */
export function useMarkActions(engine: MarkSessionEngine, onOpenGroup: (key: string) => void) {
  const { t } = useTranslation();
  const { toast } = useWorkspace();
  const retries = useRef(new Map<string, () => Promise<MarkActionResult>>());

  /** Runs one action of an item and reports its result. */
  const run = async (key: string, action: () => Promise<MarkActionResult>) => {
    retries.current.set(key, action);
    const result = await action().catch(() => ({
      status: MarkActionStatus.Failed,
      conflicts: [],
    }));
    const { status } = result;

    // Retry never repeats an action that worked, for example after a later failure of a member.
    if (status !== MarkActionStatus.Failed && retries.current.get(key) === action)
      retries.current.delete(key);

    const message = markResultMessageKey(status);

    if (status === MarkActionStatus.NeedsSelection) onOpenGroup(key);
    else if (message) toast(t(message), true);

    return status;
  };
  const isGroup = (key: string) =>
    engine.snapshot.items.some(
      (item) => item.key === key && item.subjectKind === MarkSubjectKind.Franchise,
    );

  return {
    seen(key: string) {
      if (isGroup(key)) onOpenGroup(key);
      else void run(key, () => engine.markSeen({ key }));
    },
    /** Marks Seen when there is no entry yet, then returns true when the title has an entry. */
    async ensureSeen(key: string) {
      if (engine.outcome(key)?.resolved && !engine.outcome(key)?.decision) return true;

      return (await run(key, () => engine.markSeen({ key }))) === MarkActionStatus.Applied;
    },
    clear: (key: string) => void run(key, () => engine.clear({ key })),
    setStatus: (key: string, status: Status | null) =>
      void run(key, () =>
        status === null ? engine.clear({ key }) : engine.setStatus({ key }, status),
      ),
    wantToWatch: (key: string) => void run(key, () => engine.wantToWatch({ key })),
    notSeen: (key: string) => void run(key, () => engine.decide({ key }, MarkDecisionKind.Skipped)),
    unsure: (key: string) => void run(key, () => engine.decide({ key }, MarkDecisionKind.Unsure)),
    rate: (key: string, rating: number) => void run(key, () => engine.rate({ key }, rating)),
    retry(key: string) {
      const action = retries.current.get(key);

      if (action) void run(key, action);
      else if (isGroup(key)) onOpenGroup(key);
      // After a reload the failed action is unknown, so the item asks for a new choice.
      else
        void engine.leaveUnanswered(key).catch(() => toast(t('quickMarkingPageSaveFailed'), true));
    },
    /** Skips the unanswered items of the keys. Returns the number of skipped items. */
    async skip(keys: string[]) {
      const skippable = engine.skippableKeys(keys);
      const result = await engine.skip(keys);

      // Retry of a failed skip skips again.
      for (const key of skippable) {
        if (engine.outcome(key)?.failed)
          retries.current.set(key, () => engine.decide({ key }, MarkDecisionKind.Skipped));
      }

      if (result.status === MarkActionStatus.Failed) toast(t('quickMarkingPageSaveFailed'), true);

      if (result.conflicts.length > 0) toast(t('quickMarkingPageConflict'), true);

      return result.count;
    },
    /**
     * Reverts the latest operation, or with `skipKey` only the bulk skip that starts with this item.
     * Returns the item to revisit, or null.
     */
    async undo(skipKey?: string) {
      const result = await engine.undo(skipKey);

      if (result.failed) toast(t('quickMarkingPageUndoFailed'), true);

      if (result.conflicts.length > 0) toast(t('quickMarkingPageConflict'), true);

      return result.revisitKey;
    },
  };
}
