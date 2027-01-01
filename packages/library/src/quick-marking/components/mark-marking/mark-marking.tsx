import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMobileLayout } from '../../../hooks/use-mobile-layout';
import { rememberFranchises } from '../../domain/mark-franchise-memory';
import { readMarkView } from '../../domain/mark-route';
import { MarkLoadState, MarkView } from '../../models/mark-page-model';
import { useMarkSession } from '../../mark-page/use-mark-session';
import { useMarkTitles } from '../../mark-page/use-mark-titles';
import { MarkExhaustedSlot } from '../mark-exhausted-slot/mark-exhausted-slot';
import { MarkLoading } from '../mark-loading/mark-loading';
import { MarkLoadingView } from '../mark-loading/model-mark-loading';
import { MarkRetryNotice } from '../mark-retry-notice/mark-retry-notice';
import { MarkRetryKind } from '../mark-retry-notice/model-mark-retry-notice';
import { MarkSessionScreen } from '../mark-session-screen/mark-session-screen';
import { MarkViewSwitch } from '../mark-view-switch/mark-view-switch';
import type { MarkMarkingProps } from './model-mark-marking';

/**
 * Keeps the view in the URL and shows the session of the selected filters. A view change
 * keeps the session. Desktop always shows Grid, also for a Cards link.
 */
export function MarkMarking({ request, data }: MarkMarkingProps) {
  const [parameters, setParameters] = useSearchParams();
  const mobile = useMobileLayout();
  const view = mobile ? readMarkView(parameters) : MarkView.Grid;
  const { load, engine, record, retry } = useMarkSession(request, data);
  const titles = useMarkTitles(record, data);
  // True from Next on the last item until the next session shows.
  const continued = useRef(false);

  useEffect(() => {
    if (!record) return;

    continued.current = false;
    rememberFranchises(record.items);
  }, [record?.key, record?.createdAt]);

  const setView = (next: MarkView) => {
    const changed = new URLSearchParams(parameters);

    if (next === MarkView.Cards) changed.set('view', next);
    else changed.delete('view');

    setParameters(changed, { replace: true });
  };

  return (
    <>
      {mobile && <MarkViewSwitch view={view} onChange={setView} />}
      {load === MarkLoadState.Loading && (
        <MarkLoading
          view={view === MarkView.Cards ? MarkLoadingView.Cards : MarkLoadingView.Grid}
        />
      )}
      {load === MarkLoadState.Offline && (
        <MarkRetryNotice kind={MarkRetryKind.Offline} onRetry={retry} />
      )}
      {load === MarkLoadState.Failed && (
        <MarkRetryNotice kind={MarkRetryKind.Failed} onRetry={retry} />
      )}
      {engine && record && record.items.length === 0 && <MarkExhaustedSlot record={record} />}
      {engine && record && record.items.length > 0 && (
        <MarkSessionScreen
          key={`${record.key}:${record.createdAt}`}
          engine={engine}
          titles={titles}
          view={view}
          continued={continued.current}
          onNextSession={() => {
            continued.current = true;
            retry();
          }}
        />
      )}
    </>
  );
}
