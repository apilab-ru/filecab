import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { entryTitleFor, type CatalogRecord, type Category } from '@filecab/contracts';
import { useLocalStore } from '../../hooks/use-local-store';
import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import {
  ERROR_TOAST_PERIOD,
  TOAST_PERIOD,
  UNDO_PERIOD,
  WorkspaceContext,
  type WorkspaceContextValue,
  type WorkspaceDeletion,
  type WorkspaceDraft,
  type WorkspaceOpenOptions,
  type WorkspaceRow,
  type WorkspaceState,
  type WorkspaceToast,
} from '../../models/workspace';
import { WorkspaceEditor } from '../../components/workspace-editor/workspace-editor';
import { UndoBar } from '../../components/undo-bar/undo-bar';
import type { WorkspaceProviderProps } from './model-workspace-provider';

const MAX_TOASTS = 3;

/** Keeps catalog drafts and the editor mounted across all library and catalog routes. */
export function WorkspaceProvider({
  origin,
  children,
  fullScreenEditor = false,
}: WorkspaceProviderProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const [{ state, draft, reconciling, deletions, notice, toasts }, setters] = useLocalStore(() => ({
    state: { scope: '', rows: [], repository: null } as WorkspaceState,
    draft: null as WorkspaceDraft | null,
    reconciling: null as WorkspaceRow | null,
    deletions: [] as WorkspaceDeletion[],
    notice: '' as WorkspaceContextValue['notice'],
    toasts: [] as WorkspaceToast[],
  }));
  const scope = useRef('');
  const register = useCallback((next: WorkspaceState) => {
    if (scope.current && scope.current !== next.scope) {
      setters.draft(null);
      setters.reconciling(null);
      setters.deletions([]);
      setters.notice('');
    }

    scope.current = next.scope;
    setters.state(next);
  }, []);
  const close = useCallback(
    (id?: string) => setters.draft((current) => (!id || current?.id === id ? null : current)),
    [],
  );
  const rebase = useCallback(
    () =>
      setters.draft((current) => {
        if (!current?.row) return current;

        const row = state.rows.find((row) => row.entry.entryId === current.row!.entry.entryId);
        const other = current.other
          ? state.rows.find((row) => row.entry.entryId === current.other!.entry.entryId)
          : undefined;

        return row ? { ...current, row, other } : current;
      }),
    [state.rows],
  );
  const open = useCallback(
    (
      category: Category,
      row?: WorkspaceRow,
      catalog?: CatalogRecord,
      other?: WorkspaceRow,
      options: WorkspaceOpenOptions = {},
    ) => {
      setters.draft(
        (current) =>
          current ?? { id: crypto.randomUUID(), category, row, catalog, other, ...options },
      );
      setters.reconciling(null);
    },
    [],
  );
  const { repository } = state;
  const remove = useCallback(
    async (row: WorkspaceRow) => {
      if (!repository) return;

      const { entryId } = row.entry;
      const title = entryTitleFor(row.entry, locale, t('Untitled')).text;
      const show = (deletion: WorkspaceDeletion) =>
        setters.deletions((current) =>
          [
            ...current.filter(({ tombstone }) => tombstone.entry.entryId !== entryId),
            deletion,
          ].slice(-MAX_TOASTS),
        );
      // An optimistic repository restores this placeholder after its delete is acknowledged.
      const optimistic: WorkspaceDeletion | null = repository.optimistic
        ? {
            tombstone: { entry: { ...row.entry, deleted: true }, version: row.version },
            title,
            until: Date.now() + UNDO_PERIOD,
          }
        : null;

      setters.notice('');

      if (optimistic) show(optimistic);

      try {
        const tombstone = await repository.remove(row);

        if (!optimistic) {
          setters.notice('');
          show({ tombstone, title, until: Date.now() + UNDO_PERIOD });
        }
      } catch {
        setters.deletions((current) =>
          current.filter((deletion) => deletion !== optimistic).slice(-(MAX_TOASTS - 1)),
        );
        setters.notice('deleteFailed');
        void repository.refresh().catch(() => {});
      }
    },
    [repository, locale, t],
  );
  const undo = useCallback(
    async (deletion: WorkspaceDeletion) => {
      if (!repository) return;

      setters.notice('');
      setters.deletions((current) => current.filter((item) => item !== deletion));
      try {
        await repository.restore(deletion.tombstone);
      } catch {
        setters.deletions((current) => current.slice(-(MAX_TOASTS - 1)));
        setters.notice('undoFailed');
        void repository.refresh().catch(() => {});
      }
    },
    [repository],
  );

  const toast = useCallback((message: string, error = false) => {
    const until = Date.now() + (error ? ERROR_TOAST_PERIOD : TOAST_PERIOD);
    setters.toasts((current) =>
      [
        ...current.filter((item) => item.message !== message),
        { id: crypto.randomUUID(), message, error, until },
      ].slice(-MAX_TOASTS),
    );
  }, []);
  const reopen = useCallback(
    (failed: WorkspaceDraft) => {
      let shown = false;
      setters.draft((current) => {
        shown = !current;

        return current ?? failed;
      });

      if (!shown) toast(t('catalogSaveFailed'), true);
    },
    [toast, t],
  );
  const dismissToast = useCallback(
    (id: string) => setters.toasts((current) => current.filter((item) => item.id !== id)),
    [],
  );

  useEffect(() => {
    if (!toasts.length) return;

    const next = Math.min(...toasts.map(({ until }) => until));
    const timer = setTimeout(
      () => setters.toasts((current) => current.filter(({ until }) => until > Date.now())),
      Math.max(0, next - Date.now()),
    );

    return () => clearTimeout(timer);
  }, [toasts]);

  useEffect(() => {
    if (!deletions.length) return;

    const next = Math.min(...deletions.map(({ until }) => until));
    const timer = setTimeout(
      () => setters.deletions((current) => current.filter(({ until }) => until > Date.now())),
      Math.max(0, next - Date.now()),
    );

    return () => clearTimeout(timer);
  }, [deletions]);

  const value = useMemo(
    () => ({
      origin,
      state,
      draft,
      reconciling,
      register,
      close,
      reopen,
      rebase,
      open,
      reconcile: setters.reconciling,
      deletions,
      notice,
      remove,
      undo,
      toasts,
      toast,
      dismissToast,
    }),
    [
      origin,
      state,
      draft,
      reconciling,
      register,
      close,
      reopen,
      rebase,
      open,
      deletions,
      notice,
      remove,
      undo,
      toasts,
      toast,
      dismissToast,
    ],
  );

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
      {draft && <WorkspaceEditor key={draft.id} draft={draft} fullScreen={fullScreenEditor} />}
      <UndoBar />
    </WorkspaceContext.Provider>
  );
}
