import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Status,
  enrichSnapshot,
  entryTitleFor,
  normalizeSourceUrl,
  titleFor,
  type EntryPatch,
} from '@filecab/contracts';
import { Button, ConfirmDialog, Icon, IconName } from '@filecab/ui';
import { CatalogTitle } from '../catalog-title/catalog-title';
import { EntryDescription } from '../entry-description/entry-description';
import { ProgressControl } from '../progress-control/progress-control';
import { RatingScale } from '../rating-scale/rating-scale';
import { StatusChips } from '../status-chips/status-chips';
import { useTranslation } from 'react-i18next';
import { useWorkspace } from '../../hooks/use-workspace';
import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import { useLocalStore } from '../../hooks/use-local-store';
import { useMobileLayout } from '../../hooks/use-mobile-layout';
import { WorkspaceConflictError, type WorkspacePreview } from '../../models/workspace';
import { retainedFields } from '../../domain/catalog-selection';
import { isViewingUrl, progressChange, ratingChange, statusChange } from '../../domain/entry-form';
import { MERGE_FIELD_LABELS, type WorkspaceEditorProps } from './model-workspace-editor';
import './workspace-editor.scss';
import { usePosterSource } from '../../poster/use-poster-source';

/** Returns the host name of a link without `www.`, or null for an invalid link. */
function sourceHost(link: string): string | null {
  try {
    return new URL(link).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

/** Edits catalog and manual drafts with version-bound previews and recoverable failures. */
export function WorkspaceEditor({ draft, fullScreen = false }: WorkspaceEditorProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const { state, close: closeDraft, reopen, rebase, reconcile, remove } = useWorkspace();
  // The popup has its own full-window editor. The mobile layout is for the full page only.
  const mobile = useMobileLayout() && !fullScreen;
  const full = fullScreen || mobile;
  const close = useCallback(() => closeDraft(draft.id), [closeDraft, draft.id]);
  const route = useLocation();
  const navigate = useNavigate();
  const form = useRef<HTMLFormElement>(null);
  const titleInput = useRef<HTMLTextAreaElement>(null);
  const progressHint = useId();
  const titleId = useId();
  const commentId = useId();
  const locked = useRef(false);
  const entry = draft.row?.entry;
  const { failed } = draft;
  const [values, setters] = useLocalStore(() => ({
    fields:
      failed?.fields ??
      (entry
        ? retainedFields(entry)
        : {
            // A catalog title follows the locale, so a catalog draft keeps the user title empty.
            userTitle: draft.catalog ? '' : (draft.title ?? ''),
            status: draft.catalog ? Status.Planned : null,
            rating: 0,
            progress: 0,
            comment: '',
          }),
    category: failed?.category ?? entry?.category ?? draft.category,
    // The link is read-only. An edit can only remove it. A Page tab save sets `draft.link`.
    link: failed?.link ?? entry?.sources[0]?.originalUrl ?? '',
    dirty: Boolean(
      failed ||
      draft.catalog ||
      draft.title ||
      (draft.link && entry?.sources[0]?.normalizedUrl !== normalizeSourceUrl(draft.link)),
    ),
    busy: false,
    error: failed ? 'catalogSaveFailed' : '',
    conflict: failed?.conflict ?? false,
    preview: null as WorkspacePreview | null,
    // The status and progress that a score in this draft replaced with Watched.
    beforeRating: null as Pick<ReturnType<typeof retainedFields>, 'status' | 'progress'> | null,
  }));
  const association = Boolean(draft.row && draft.catalog);
  const save = async (): Promise<boolean> => {
    if (locked.current || !form.current?.reportValidity() || !state.repository) return false;

    locked.current = true;
    setters.busy(true);
    setters.error('');
    setters.conflict(false);
    try {
      let sourceUrls: string[] | undefined;

      if (draft.link) sourceUrls = [draft.link];
      else if (entry) sourceUrls = values.link ? [values.link] : [];

      const fields: EntryPatch = {
        ...values.fields,
        category: values.category,
        ...(sourceUrls ? { sourceUrls } : {}),
      };

      if (association && draft.row && draft.catalog) {
        if (!values.preview) {
          const preview = await state.repository.preview(
            draft.row,
            draft.catalog,
            draft.other,
            values.fields,
          );

          // A merge deletes the other entry, so the owner confirms the preview. A plain
          // association applies at once; the preview still checks the version.
          if (draft.other) {
            setters.preview(preview);

            return false;
          }

          await preview.confirm();
        } else {
          await values.preview.confirm();
        }
      } else {
        const { repository } = state;
        const saved = repository.save(
          draft.row?.entry.entryId ?? draft.id,
          values.category,
          fields,
          draft.row,
          draft.catalog,
        );

        // The library shows the change at once. A rejected save opens this draft again.
        if (repository.optimistic) {
          const input = { fields: values.fields, category: values.category, link: values.link };
          saved.catch((error: unknown) => {
            reopen({
              ...draft,
              failed: { ...input, conflict: error instanceof WorkspaceConflictError },
            });
            void repository.refresh().catch(() => {});
          });
        } else {
          await saved;
        }
      }

      setters.dirty(false);
      close();

      return true;
    } catch (error) {
      setters.error('catalogSaveFailed');
      setters.conflict(error instanceof WorkspaceConflictError);
      setters.preview(null);
      void state.repository.refresh().catch(() => {});

      return false;
    } finally {
      locked.current = false;
      setters.busy(false);
    }
  };
  const titleRequired = !draft.catalog && !entry?.catalogId;
  // An entry linked to the catalog shows the catalog title for the locale instead of a Title field.
  let catalogTitle: string | null = null;

  if (draft.catalog) catalogTitle = titleFor(draft.catalog.snapshot, locale, t('Untitled')).text;
  else if (entry?.catalogId) catalogTitle = entryTitleFor(entry, locale, t('Untitled')).text;

  const pageLink = draft.link ? normalizeSourceUrl(draft.link) : null;
  // A Page tab save moves the link from the entry that holds it now.
  const linkOwner = pageLink
    ? state.rows.find(
        (row) =>
          row.entry.entryId !== entry?.entryId &&
          row.entry.sources.some((source) => source.normalizedUrl === pageLink),
      )
    : undefined;
  // A catalog draft shows the catalog metadata, such as the poster. An association merges it
  // into the entry snapshot, as the save does.
  let snapshot = entry?.snapshot ?? draft.catalog?.snapshot;

  if (entry && draft.catalog) snapshot = enrichSnapshot(entry.snapshot, draft.catalog.snapshot);

  const total = snapshot?.episodeCount || null;
  const [commentOpen, setCommentOpen] = useState(Boolean(values.fields.comment));
  const poster = usePosterSource(snapshot);
  const source = draft.link ?? values.link;
  const host = source && isViewingUrl(source) ? sourceHost(source) : null;
  const year = snapshot?.year ?? null;
  useLayoutEffect(() => {
    titleInput.current?.setCustomValidity(
      titleRequired && !values.fields.userTitle.trim() ? t('blankTitle') : '',
    );
  });
  /** Discards the draft fields and loads the latest saved version of the entry. */
  const reload = () => {
    const latest = state.rows.find(({ entry: row }) => row.entryId === entry?.entryId);

    if (!latest) {
      close();

      return;
    }

    rebase();
    setters.fields(retainedFields(latest.entry));
    setters.beforeRating(null);
    setters.category(latest.entry.category);
    setters.link(latest.entry.sources[0]?.originalUrl ?? '');
    setters.dirty(false);
    setters.preview(null);
    setters.error('');
    setters.conflict(false);
  };
  const change = (patch: Partial<typeof values.fields>) => {
    setters.fields((current) => ({ ...current, ...patch }));
    setters.dirty(true);
    setters.preview(null);

    // A later choice of the owner replaces the values that Clear can restore.
    if ('status' in patch || 'progress' in patch) setters.beforeRating(null);
  };
  /** Changes the draft score. Clear also undoes the Watched status that a score set in this draft. */
  const rate = (rating: number) => {
    if (rating === 0 && values.beforeRating) {
      change({ rating, ...values.beforeRating });

      return;
    }

    const { status, progress } = values.fields;
    const patch = ratingChange(status, rating, total);
    change(patch);

    if (patch.status) setters.beforeRating({ status, progress });
  };
  // Find match opens the full-page catalog, so the popup does not offer it.
  const canFindMatch =
    Boolean(entry && !entry.catalogId && !draft.catalog && !values.dirty) &&
    /^\/(library|catalog)\//.test(route.pathname);
  const cancel = () => {
    if (values.busy) return;

    close();
  };

  // The desktop and popup editor show progress next to the poster. The mobile editor keeps a
  // labeled Progress section.
  const progress = (
    <>
      <ProgressControl
        live
        className={`workspace-editor__progress${mobile ? '' : ' workspace-editor__progress--heading'}`}
        value={values.fields.progress}
        total={total}
        describedBy={total === null ? progressHint : undefined}
        onChange={(next) => change(progressChange(values.fields.status, next))}
      />
      {total === null && (
        <p id={progressHint} className="workspace-editor__hint workspace-editor__progress-hint">
          {t('episodeTotalUnknown')}
        </p>
      )}
    </>
  );

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) cancel();
      }}
      className={`workspace-editor-dialog${full ? ' workspace-editor-dialog--full' : ''}${mobile ? ' workspace-editor-dialog--mobile' : ''}`}
      title={t(entry ? 'editEntry' : 'addTitle')}
      headerActions={
        // In the mobile layout, the header deletes a saved entry. Undo is in the message bar.
        mobile && draft.row ? (
          <Button
            type="button"
            className="workspace-editor__delete"
            aria-label={t('Delete')}
            title={t('Delete')}
            disabled={values.busy}
            onClick={() => {
              const row = draft.row!;

              close();
              void remove(row);
            }}
          >
            <Icon name={IconName.Trash} />
          </Button>
        ) : (
          <Button
            type="button"
            className="workspace-editor__close"
            aria-label={t('close')}
            title={t('close')}
            disabled={values.busy}
            onClick={cancel}
          >
            <Icon name={IconName.Close} />
          </Button>
        )
      }
      description={association ? t('catalogAssociationDescription') : undefined}
    >
      <form
        className="workspace-editor"
        ref={form}
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="workspace-editor__body">
          <div className="workspace-editor__heading">
            <div className="workspace-editor__poster">
              {poster.src ? (
                <img
                  key={poster.imageKey}
                  className="workspace-editor__poster-image"
                  src={poster.src}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={poster.onError}
                />
              ) : (
                <span className="workspace-editor__poster-empty">
                  <Icon name={IconName.Library} />
                  {t('poster')}
                </span>
              )}
            </div>
            <div className="workspace-editor__identity">
              {/* A textarea inside its label adds its text to the label, so the label points to it. */}
              {catalogTitle !== null ? (
                <CatalogTitle title={catalogTitle} titles={snapshot?.titles ?? {}} />
              ) : (
                <div className="workspace-editor__field">
                  <label htmlFor={titleId}>{t('Title')}</label>
                  <textarea
                    id={titleId}
                    ref={titleInput}
                    className="workspace-editor__input workspace-editor__title"
                    name="title"
                    rows={1}
                    required={titleRequired}
                    maxLength={10000}
                    value={values.fields.userTitle}
                    // A title has one line. Enter saves, as in the other fields.
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        form.current?.requestSubmit();
                      }
                    }}
                    onChange={(event) =>
                      change({ userTitle: event.target.value.replace(/\s*[\r\n]+\s*/g, ' ') })
                    }
                  />
                </div>
              )}
              <p className="workspace-editor__meta">
                {host && (
                  <>
                    <Icon name={IconName.Link} />
                    <span>
                      {t('sourceFrom')}{' '}
                      <a
                        className="workspace-editor__source"
                        href={source}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {host}
                      </a>
                    </span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span>{t(values.category)}</span>
                {year !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{year}</span>
                  </>
                )}
              </p>
              {!mobile && <div className="workspace-editor__heading-progress">{progress}</div>}
            </div>
          </div>
          <div className="workspace-editor__field">
            <span className="workspace-editor__label" aria-hidden="true">
              {t('Status')}
            </span>
            <StatusChips
              value={values.fields.status}
              onChange={(status) => change(statusChange(status, total))}
            />
          </div>
          <RatingScale value={values.fields.rating} disabled={values.busy} onChange={rate} />
          {mobile && (
            <div className="workspace-editor__progress-field">
              <span className="workspace-editor__label" aria-hidden="true">
                {t('Progress')}
              </span>
              {progress}
            </div>
          )}
          {/* The mobile editor always shows the comment field. */}
          {mobile || commentOpen || values.fields.comment ? (
            <div className="workspace-editor__field">
              <label className="workspace-editor__label" htmlFor={commentId}>
                {t('Comment')}
              </label>
              <textarea
                id={commentId}
                className="workspace-editor__input workspace-editor__comment"
                maxLength={100000}
                rows={mobile ? 3 : undefined}
                placeholder={mobile ? t('addNote') : undefined}
                // The owner opened the field to write, so it gets the focus.
                autoFocus={commentOpen && !values.fields.comment}
                value={values.fields.comment}
                onChange={(event) => change({ comment: event.target.value })}
              />
            </div>
          ) : (
            <button
              type="button"
              className="workspace-editor__add-comment"
              onClick={() => setCommentOpen(true)}
            >
              <Icon name={IconName.Plus} />
              {t('addComment')}
            </button>
          )}
          {snapshot && <EntryDescription snapshot={snapshot} />}
          {linkOwner && (
            <p className="workspace-editor__hint workspace-editor__hint--warning" role="status">
              {t('linkMoves', {
                title: entryTitleFor(linkOwner.entry, locale, t('Untitled')).text,
              })}
            </p>
          )}
          {entry && !draft.link && (
            <div className="workspace-editor__viewing">
              <span className="workspace-editor__label">{t('ViewingLink')}</span>
              <div className="workspace-editor__link">
                {values.link && isViewingUrl(values.link) && (
                  <a
                    className="workspace-editor__link-url"
                    href={values.link}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {values.link}
                  </a>
                )}
                {values.link && !isViewingUrl(values.link) && (
                  <span className="workspace-editor__link-url">{values.link}</span>
                )}
                {!values.link && <span className="workspace-editor__hint">{t('noLink')}</span>}
                {values.link && (
                  <Button
                    type="button"
                    disabled={association}
                    onClick={() => {
                      setters.link('');
                      setters.dirty(true);
                      setters.preview(null);
                    }}
                  >
                    {t('removeLink')}
                  </Button>
                )}
              </div>
            </div>
          )}
          {draft.other && (
            <section className="workspace-editor__merge">
              <p>{t('catalogMergeChoices')}</p>
              {(Object.keys(values.fields) as (keyof typeof values.fields)[]).map((field) => (
                <label className="workspace-editor__field" key={field}>
                  {t(MERGE_FIELD_LABELS[field])}
                  <select
                    className="workspace-editor__input"
                    defaultValue="survivor"
                    onChange={(event) =>
                      change({
                        [field]:
                          event.target.value === 'other'
                            ? draft.other!.entry[field]
                            : entry![field],
                      })
                    }
                  >
                    <option value="survivor">
                      {t('catalogKeepManual')}: {String(entry![field] ?? '')}
                    </option>
                    <option value="other">
                      {t('catalogKeepSaved')}: {String(draft.other!.entry[field] ?? '')}
                    </option>
                  </select>
                </label>
              ))}
            </section>
          )}
          {values.preview && (
            <section className="workspace-editor__preview" aria-label={t('catalogPreview')}>
              <h3 className="workspace-editor__preview-title">{t('catalogPreview')}</h3>
              {values.preview.changes.map(({ before, proposed }) => (
                <div className="workspace-editor__preview-entry" key={before.entryId}>
                  <p>{before.userTitle || before.entryId}</p>
                  <dl>
                    <dt>{t('Title')}</dt>
                    <dd>{proposed.userTitle}</dd>
                    <dt>{t('Status')}</dt>
                    <dd>{proposed.status ? t(proposed.status) : t('No status')}</dd>
                    <dt>{t('Rating')}</dt>
                    <dd>{proposed.rating}</dd>
                    <dt>{t('Progress')}</dt>
                    <dd>{proposed.progress}</dd>
                    <dt>{t('Comment')}</dt>
                    <dd>{proposed.comment}</dd>
                    <dt>{t('ViewingLink')}</dt>
                    <dd>{proposed.sources[0]?.originalUrl ?? t('noLink')}</dd>
                    <dt>{t('catalogRetainedIdentity')}</dt>
                    <dd>
                      {proposed.entryId} · {proposed.createdAt}
                    </dd>
                    <dt>{t('catalogAction')}</dt>
                    <dd>{t(proposed.deleted ? 'Deleted' : 'catalogKeep')}</dd>
                  </dl>
                </div>
              ))}
            </section>
          )}
          {values.error && !(draft.row && values.conflict) && (
            <p className="workspace-editor__error" role="alert">
              {t(values.error, { defaultValue: values.error })}
            </p>
          )}
          {draft.row && values.conflict && (
            <section className="workspace-editor__conflict" role="alert">
              <p className="workspace-editor__error">{t('entryConflict')}</p>
              <div className="workspace-editor__actions">
                <Button type="button" onClick={reload}>
                  {t('Reload entry')}
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    rebase();
                    setters.preview(null);
                    setters.error('');
                    setters.conflict(false);
                  }}
                >
                  {t('catalogRebase')}
                </Button>
              </div>
            </section>
          )}
        </div>
        <div className="workspace-editor__footer">
          <span className="workspace-editor__keys" aria-hidden="true">
            <kbd className="workspace-editor__key">Enter</kbd> {t('keySave')}
            <kbd className="workspace-editor__key">Esc</kbd> {t('keyCancel')}
          </span>
          {canFindMatch && (
            <Button
              type="button"
              className="workspace-editor__find"
              onClick={() => {
                reconcile(draft.row!);
                close();
                navigate(
                  `/catalog/${entry!.category}${new URLSearchParams(route.search).get('view') === 'list' ? '?view=list' : ''}`,
                );
              }}
            >
              {t('catalogFindMatch')}
            </Button>
          )}
          <Button
            type="button"
            className="workspace-editor__cancel"
            disabled={values.busy}
            onClick={cancel}
          >
            {t('Cancel')}
          </Button>
          <Button
            type="submit"
            className="fc-button--primary"
            disabled={values.busy || !values.dirty || values.conflict || !state.repository}
          >
            {t(values.preview ? 'catalogConfirm' : 'save')}
          </Button>
        </div>
      </form>
    </ConfirmDialog>
  );
}
