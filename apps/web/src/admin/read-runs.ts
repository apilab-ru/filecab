import type { CatalogJobHistoryItem } from '@filecab/contracts';
import type { AdminContextValue } from './models/admin-context';
import type { HistoryFilter } from './models/history-filter';

/** The pages that one chart reads at most. */
const MAX_PAGES = 5;

/** The runs of a period. */
export interface RunsResult {
  runs: CatalogJobHistoryItem[];
  /** True when the page limit left older runs of the period unread. */
  truncated: boolean;
}

/** Reads the runs that started on or after a day, the newest first. */
export async function readRuns(
  api: AdminContextValue['api'],
  filter: HistoryFilter,
  since: string,
): Promise<RunsResult> {
  const runs: CatalogJobHistoryItem[] = [];
  let cursor: string | undefined;

  for (let page = 0; page < MAX_PAGES; page++) {
    const history = await api.jobHistory({ ...filter, limit: 100, cursor });
    const recent = history.items.filter((item) => item.createdAt >= since);
    runs.push(...recent);

    if (recent.length < history.items.length || !history.nextCursor)
      return { runs, truncated: false };

    cursor = history.nextCursor;
  }

  return { runs, truncated: true };
}
