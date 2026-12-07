import { useEffect, useRef } from 'react';
import { Status, type EntryPatch } from '@filecab/contracts';
import { useLocalStore } from '../../hooks/use-local-store';
import { LibraryCard } from '../library-card/library-card';
import { MobileEntry } from '../mobile-entry/mobile-entry';
import type { CardAction } from '../library-card/model-library-card';
import { useTranslation } from 'react-i18next';
import { useWorkspace } from '../../hooks/use-workspace';
import { catalogResultState, useCatalogSelect } from '../../hooks/use-catalog-select';
import type { CatalogResultProps } from './model-catalog-result';

/** Shows catalog metadata and separate private saved state without treating titles as identity. */
export function CatalogResult({ record, readOnly = false, mobileLayout }: CatalogResultProps) {
  const { t } = useTranslation();
  const { state, open, draft, reconciling, remove } = useWorkspace();
  const [{ busy, error }, setters] = useLocalStore(() => ({ busy: false, error: '' }));
  const locked = useRef(false);
  const creationId = useRef(crypto.randomUUID());
  const { saved, conflict } = catalogResultState(state.rows, record);
  const savedId = saved?.entry.entryId;
  const select = useCatalogSelect();
  const blocked = conflict || Boolean(draft) || !state.repository || busy;

  useEffect(() => {
    // Keep the creation ID for retries until the saved entry is visible.
    if (savedId === creationId.current) creationId.current = crypto.randomUUID();
  }, [savedId]);

  const save = async (fields: EntryPatch) => {
    if (locked.current || blocked || !state.repository) return;

    // An optimistic repository shows the entry at once, so the card stays available.
    const optimistic = Boolean(state.repository.optimistic);
    locked.current = !optimistic;
    setters.busy(!optimistic);
    setters.error('');
    try {
      await state.repository.save(
        saved?.entry.entryId ?? creationId.current,
        record.category,
        fields,
        saved,
        saved ? undefined : record,
      );
    } catch {
      setters.error(t('catalogSaveFailed'));
      void state.repository.refresh().catch(() => {});
    } finally {
      locked.current = false;
      setters.busy(false);
    }
  };
  const resolveLink = readOnly && Boolean(reconciling);
  let actionLabel: string = t(reconciling ? 'catalogAssociate' : 'addTitle');

  if (resolveLink) actionLabel = t('catalogMatchLink');

  const primaryAction: CardAction = {
    label: actionLabel,
    appearance: resolveLink ? 'link' : undefined,
    disabled: blocked,
    onClick: () => {
      if (reconciling) {
        open(
          record.category,
          reconciling,
          record,
          saved?.entry.entryId !== reconciling.entry.entryId ? saved : undefined,
        );
      } else {
        void save({
          userTitle: '',
          status: Status.Planned,
          rating: 0,
          progress: 0,
          comment: '',
          sourceUrls: [],
        });
      }
    },
  };

  const card = {
    entry: readOnly ? undefined : saved?.entry,
    snapshot: record.snapshot,
    showProviderRating: readOnly || !saved,
    readOnly,
    category: resolveLink ? record.category : undefined,
    edit: !readOnly && !reconciling && !blocked ? () => select(record) : undefined,
    remove: !readOnly && saved && !blocked ? () => void remove(saved) : undefined,
    primaryAction: reconciling || (!readOnly && !saved) ? primaryAction : undefined,
    alert: conflict ? t('catalogIdentityConflict') : error || undefined,
  };

  if (mobileLayout) return <MobileEntry {...card} layout={mobileLayout} />;

  return <LibraryCard {...card} />;
}
