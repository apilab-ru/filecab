import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  Category,
  emptySnapshot,
  MarkDecisionKind,
  MarkSubjectKind,
  Status,
} from '@filecab/contracts';
import { useWorkspace } from '../../../hooks/use-workspace';
import { storedFranchises } from '../../domain/mark-franchise-memory';
import type { MarkListedDecision } from '../../models/mark-page-model';
import { seenEntryValues, statusEntryValues, type MarkEntryValues } from '../../session';
import { MarkPrivateList } from '../mark-private-list/mark-private-list';
import type { MarkPrivateListItem } from '../mark-private-tile/model-mark-private-tile';
import { MarkTitleHost } from '../mark-title-host/mark-title-host';
import { MARK_LISTS_RELOAD_DEBOUNCE_MS, type MarkListsProps } from './model-mark-lists';

/** One list item with the title that its details show. */
interface ListedDecision extends MarkPrivateListItem {
  subjectKind: MarkSubjectKind;
  subjectId: string;
  catalogId: string | null;
  /** False while the catalog record is not loaded: the item is a placeholder. */
  loaded: boolean;
}

/**
 * Returns the decisions of the category, in their order, with their artwork. A title that did not
 * load has no known category, so it shows as a placeholder in each list and is never hidden.
 */
async function loadList(
  { data, category }: MarkListsProps,
  decisions: MarkListedDecision[],
): Promise<ListedDecision[]> {
  const franchises = storedFranchises();
  const leadOf = (subjectKind: MarkSubjectKind, subjectId: string) =>
    subjectKind === MarkSubjectKind.Title ? subjectId : (franchises[subjectId]?.catalogId ?? null);
  const titles = await data
    .loadTitles(
      decisions.flatMap(({ subjectKind, subjectId }) => leadOf(subjectKind, subjectId) ?? []),
    )
    .catch((): Awaited<ReturnType<typeof data.loadTitles>> => ({}));

  return decisions.flatMap(({ subjectKind, subjectId }) => {
    const catalogId = leadOf(subjectKind, subjectId);
    const record = catalogId ? titles[catalogId] : undefined;
    // Only anime has franchise decisions.
    const itemCategory =
      subjectKind === MarkSubjectKind.Franchise ? Category.Anime : record?.category;

    if (itemCategory !== undefined && itemCategory !== category) return [];

    // A franchise without a record is named by its key. A title has the generic label.
    const snapshot = record?.snapshot ?? {
      ...emptySnapshot(),
      ...(subjectKind === MarkSubjectKind.Franchise && {
        titles: { en: subjectId.slice(subjectId.indexOf(':') + 1) },
      }),
    };

    return [
      {
        key: `${subjectKind}:${subjectId}`,
        subjectKind,
        subjectId,
        catalogId,
        snapshot,
        loaded: record !== undefined,
        year: record?.snapshot.year ?? franchises[subjectId]?.year ?? null,
      },
    ];
  });
}

/** Shows Skipped or Don't remember of the category, with Restore and the title panel. */
export function MarkLists(props: MarkListsProps) {
  const { kind, category, data } = props;
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { toast } = useWorkspace();
  const [items, setItems] = useState<ListedDecision[]>([]);
  const [detailsKey, setDetailsKey] = useState<string | null>(null);
  const details = items.find((item) => item.key === detailsKey);

  useEffect(() => {
    // The items of another list never show under this heading.
    setItems([]);
    setDetailsKey(null);
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let latest = 0;
    // The watch also reports entry changes, so only a change of the decisions loads the list. A
    // list with a placeholder loads again.
    let shown: string | null = null;
    const load = async () => {
      const run = ++latest;
      const decisions = (await data.listDecisions()).filter((item) => item.decision === kind);
      const signature = JSON.stringify(decisions);

      if (signature === shown) return;

      const next = await loadList(props, decisions);

      if (!active || run !== latest) return;

      shown = next.every((item) => item.loaded) ? signature : null;
      setItems(next);
    };
    const reload = () => void load().catch(() => {});
    const stop = data.watch(() => {
      clearTimeout(timer);
      timer = setTimeout(reload, MARK_LISTS_RELOAD_DEBOUNCE_MS);
    });
    // The watch reports only changes, so the first load starts here.
    reload();
    window.addEventListener('online', reload);

    return () => {
      active = false;
      window.removeEventListener('online', reload);
      clearTimeout(timer);
      stop();
    };
  }, [kind, category, data]);

  /** Reports a failed write of a list action. */
  const save = (task: Promise<unknown>) =>
    void task.catch(() => toast(t('quickMarkingPageSaveFailed'), true));
  /** Restores or changes the decision of an item. */
  const decide = (item: ListedDecision, decision: MarkDecisionKind | null) =>
    data.ports.decisions.write(
      { subjectKind: item.subjectKind, subjectId: item.subjectId },
      decision,
    );
  /** Adds the title to the library, which replaces its private decision. */
  const add = async (item: ListedDecision, status: Status | null) => {
    const facts = item.snapshot;
    const context = { category, releaseState: null, facts };
    const values: MarkEntryValues =
      status === null ? seenEntryValues(context, null) : statusEntryValues(context, status, null);

    // The decision goes only after the entry exists, so a failed write loses nothing.
    await data.ports.library.create(item.catalogId!, category, values);
    await decide(item, null);
    setDetailsKey(null);
  };

  return (
    <>
      <MarkPrivateList
        kind={kind}
        category={category}
        items={items}
        onBack={() => navigate(`/mark/${category}`)}
        onDetails={setDetailsKey}
        onRestore={(key) => {
          const item = items.find((candidate) => candidate.key === key);

          if (item) save(decide(item, null));
        }}
      />
      {details && (
        <MarkTitleHost
          snapshot={details.snapshot}
          status={null}
          // A franchise has no single title to mark, and a placeholder has no known category,
          // so their panel only shows the facts.
          disabled={details.subjectKind === MarkSubjectKind.Franchise || !details.loaded}
          onClose={() => setDetailsKey(null)}
          onRetry={() => {}}
          onSeen={() => save(add(details, null))}
          onStatus={(status) => {
            if (status) save(add(details, status));
          }}
          onWantToWatch={() => save(add(details, Status.Planned))}
          onNotSeen={() => save(decide(details, MarkDecisionKind.Skipped))}
          onDontRemember={() => save(decide(details, MarkDecisionKind.Unsure))}
        />
      )}
    </>
  );
}
