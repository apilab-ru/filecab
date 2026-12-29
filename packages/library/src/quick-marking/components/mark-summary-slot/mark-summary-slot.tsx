import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useWorkspace } from '../../../hooks/use-workspace';
import { followingFilters, nextOf, useFollowNext } from '../../domain/mark-next-step';
import { markPeriodLabel } from '../../domain/mark-period-label';
import { watchingCount } from '../../domain/session-views';
import { MarkNextKind, type MarkNext } from '../../models/mark-next';
import { MarkFinalizeDialog } from '../mark-finalize-dialog/mark-finalize-dialog';
import { MarkSummary } from '../mark-summary/mark-summary';
import type { MarkSummarySlotProps } from './model-mark-summary-slot';

/** Shows the summary and finishes the session before each choice that leaves it. */
export function MarkSummarySlot({ engine, onNextSession, onRateAdded }: MarkSummarySlotProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const followNext = useFollowNext();
  const { toast } = useWorkspace();
  // The choice that waits while failed marks remain.
  const [blocked, setBlocked] = useState<(() => void) | null>(null);
  const record = engine.snapshot;
  const { category, period, genre, country } = record;
  const following = record.exhausted ? followingFilters(category, period) : null;
  const progress = engine.progress();
  const next: MarkNext | null = record.exhausted
    ? nextOf(t, following)
    : { kind: MarkNextKind.Session, label: '' };

  /** Finishes the session, then runs the choice. Failed marks ask first. */
  const finish = async (choice: () => void, leaveFailed = false) => {
    const result = await engine.finalize({ leaveFailed }).catch(() => null);

    if (!result) toast(t('quickMarkingPageSaveFailed'), true);
    else if (result.finished) choice();
    else setBlocked(() => choice);
  };
  const openLibrary = () => void finish(() => navigate(`/library/${category}`));
  const openNext = () => {
    if (following) followNext(following, { genre, country });
    else onNextSession();
  };

  return (
    <>
      <MarkSummary
        category={category}
        periodLabel={markPeriodLabel(t, period)}
        answered={progress.answered}
        total={progress.total}
        summary={engine.summary()}
        watching={watchingCount(record)}
        exhausted={record.exhausted}
        next={next}
        onRateAdded={(entryIds) => void finish(() => onRateAdded(entryIds))}
        onNext={() => void finish(openNext)}
        onOpenLibrary={openLibrary}
        onDone={openLibrary}
      />
      {blocked && (
        <MarkFinalizeDialog
          onBack={() => setBlocked(null)}
          onLeave={() => {
            setBlocked(null);
            void finish(blocked, true);
          }}
        />
      )}
    </>
  );
}
