import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { MarkDecisionKind } from '@filecab/contracts';
import { useWorkspace } from '../../../hooks/use-workspace';
import { useRateEntry } from '../../mark-page/use-rate-entry';
import { MarkLists } from '../mark-lists/mark-lists';
import { MarkMarking } from '../mark-marking/mark-marking';
import { MarkRatingRun } from '../mark-rating-run/mark-rating-run';
import { MarkRatingRunKind } from '../mark-rating-run/model-mark-rating-run';
import type { MarkReadyProps } from './model-mark-ready';

/** Maps the `list` URL value to the private list. */
const LIST_KINDS: Record<string, MarkDecisionKind> = {
  skipped: MarkDecisionKind.Skipped,
  unsure: MarkDecisionKind.Unsure,
};

/** Shows a private list, the Rate added run or the marking views of the category. */
export function MarkReady({ category, data }: MarkReadyProps) {
  const [parameters] = useSearchParams();
  const navigate = useNavigate();
  const { state } = useWorkspace();
  const rate = useRateEntry();
  const [rateIds, setRateIds] = useState<string[] | null>(null);
  const list = LIST_KINDS[parameters.get('list') ?? ''];
  const openLibrary = () => navigate(`/library/${category}`);
  // The run keeps the entries that it got first, so they are read once.
  const rateEntries = useMemo(() => {
    const ids = new Set(rateIds);

    return state.rows.map(({ entry }) => entry).filter((entry) => ids.has(entry.entryId));
  }, [rateIds]);

  if (rateIds)
    return (
      <MarkRatingRun
        kind={MarkRatingRunKind.Added}
        entries={rateEntries}
        onRate={rate}
        onExit={openLibrary}
        onOpenLibrary={openLibrary}
      />
    );

  if (list) return <MarkLists kind={list} category={category} data={data} />;

  return <MarkMarking category={category} data={data} onRateAdded={setRateIds} />;
}
