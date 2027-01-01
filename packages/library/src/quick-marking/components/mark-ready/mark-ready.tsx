import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useWorkspace } from '../../../hooks/use-workspace';
import { useRateEntry } from '../../mark-page/use-rate-entry';
import { readMarkList, readMarkRequest, writeMarkFilters } from '../../domain/mark-route';
import { MarkFilterBar } from '../mark-filter-bar/mark-filter-bar';
import { MarkLists } from '../mark-lists/mark-lists';
import { MarkMarking } from '../mark-marking/mark-marking';
import { MarkRatingRun } from '../mark-rating-run/mark-rating-run';
import { MarkRatingRunKind } from '../mark-rating-run/model-mark-rating-run';
import type { MarkReadyProps } from './model-mark-ready';

/** Shows a private list, the Rate added run or the marking views of the category. */
export function MarkReady({ category, data }: MarkReadyProps) {
  const [parameters, setParameters] = useSearchParams();
  const navigate = useNavigate();
  const { state } = useWorkspace();
  const rate = useRateEntry();
  const [rateIds, setRateIds] = useState<string[] | null>(null);
  const list = readMarkList(parameters);
  const request = readMarkRequest(category, parameters);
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

  return (
    <>
      <MarkFilterBar
        category={category}
        filters={{ ...request, list }}
        onChange={(filters) =>
          setParameters(writeMarkFilters(parameters, filters), { replace: filters.list === list })
        }
      />
      {list ? (
        <MarkLists
          kind={list}
          category={category}
          data={data}
          onBack={() => setParameters(writeMarkFilters(parameters, { ...request, list: null }))}
        />
      ) : (
        <MarkMarking request={request} data={data} onRateAdded={setRateIds} />
      )}
    </>
  );
}
