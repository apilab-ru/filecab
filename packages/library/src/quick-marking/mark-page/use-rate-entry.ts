import { useWorkspace } from '../../hooks/use-workspace';

/** Saves a score with the current version of the entry. False means a failed write. */
export function useRateEntry() {
  const { state } = useWorkspace();

  return async (entryId: string, rating: number) => {
    const row = state.rows.find((candidate) => candidate.entry.entryId === entryId);

    if (!row || !state.repository) return false;

    await state.repository.save(entryId, row.entry.category, { rating }, row);

    return true;
  };
}
