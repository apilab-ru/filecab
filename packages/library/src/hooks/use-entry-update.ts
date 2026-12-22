import { useRef } from 'react';
import type { Entry, EntryPatch } from '@filecab/contracts';
import { useTranslation } from 'react-i18next';
import { useLocalStore } from './use-local-store';
import { useWorkspace } from './use-workspace';

/** Saves one direct entry change with the current owner revision and keeps the failure message. */
export function useEntryUpdate(entry?: Entry) {
  const { t } = useTranslation();
  const { state, draft, toast } = useWorkspace();
  const [{ busy, error }, setters] = useLocalStore(() => ({ busy: false, error: '' }));
  const locked = useRef(false);
  const row = state.rows.find((row) => row.entry.entryId === entry?.entryId && !row.entry.deleted);
  const disabled = !row || !state.repository || Boolean(draft);
  const update = async (patch: EntryPatch): Promise<boolean> => {
    if (locked.current || disabled || !row || !state.repository) return false;

    const { repository } = state;

    // The rows show the change at once, so the control closes. A rejection rolls the row back
    // and shows a toast, because the control that started the change can be closed.
    if (repository.optimistic) {
      setters.error('');
      repository.save(row.entry.entryId, row.entry.category, patch, row).catch(() => {
        toast(t('catalogSaveFailed'), true);
        void repository.refresh().catch(() => {});
      });

      return true;
    }

    // The controls stay enabled while the save runs, so they do not blink. The lock ignores a
    // second change until the first one ends.
    locked.current = true;
    setters.busy(true);
    setters.error('');
    try {
      await repository.save(row.entry.entryId, row.entry.category, patch, row);

      return true;
    } catch {
      setters.error(t('catalogSaveFailed'));
      void repository.refresh().catch(() => {});

      return false;
    } finally {
      locked.current = false;
      setters.busy(false);
    }
  };

  return { busy, error, disabled, update };
}
