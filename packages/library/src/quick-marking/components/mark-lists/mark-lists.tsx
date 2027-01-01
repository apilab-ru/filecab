import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Category,
  emptySnapshot,
  type MarkDecisionKey,
  MarkDecisionKind,
  MarkSubjectKind,
  type ReleaseState,
  Status,
} from '@filecab/contracts';
import { useWorkspace } from '../../../hooks/use-workspace';
import { storedFranchises } from '../../domain/mark-franchise-memory';
import type { MarkListedDecision } from '../../models/mark-page-model';
import { seenEntryValues, statusEntryValues, type MarkEntryValues } from '../../session';
import { MarkPrivateList } from '../mark-private-list/mark-private-list';
import type { MarkPrivateListItem } from '../mark-private-tile/model-mark-private-tile';
import { MarkTitleHost } from '../mark-title-host/mark-title-host';
import { addListedTitle, decideListedTitle, withoutLibraryTitles } from './listed-title-actions';
import { MARK_LISTS_RELOAD_DEBOUNCE_MS, type MarkListsProps } from './model-mark-lists';

/** One list item with the title that its details show. */
interface ListedDecision extends MarkPrivateListItem {
  subjectKind: MarkSubjectKind;
  subjectId: string;
  catalogId: string | null;
  releaseState: ReleaseState | null;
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
        releaseState: record?.releaseState ?? null,
        snapshot,
        loaded: record !== undefined,
        year: record?.snapshot.year ?? franchises[subjectId]?.year ?? null,
      },
    ];
  });
}

/** Returns the decision key of an item, without its display fields. */
function keyOf({ subjectKind, subjectId }: ListedDecision): MarkDecisionKey {
  return { subjectKind, subjectId };
}

/** Shows Skipped or Don't remember of the category, with Restore and the title panel. */
export function MarkLists(props: MarkListsProps) {
  const { kind, category, data, onBack } = props;
  const { t } = useTranslation();
  const { toast } = useWorkspace();
  const [items, setItems] = useState<ListedDecision[]>([]);
  const [detailsKey, setDetailsKey] = useState<string | null>(null);
  // The Retry of each title with a failed choice.
  const [failures, setFailures] = useState<ReadonlyMap<string, () => void>>(new Map());
  // The titles with an add in progress, so a second tap adds nothing.
  const adding = useRef(new Set<string>());
  const details = items.find((item) => item.key === detailsKey);

  useEffect(() => {
    // The items of another list never show under this heading.
    setItems([]);
    setDetailsKey(null);
    setFailures(new Map());
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let latest = 0;
    // The watch also reports entry changes, so only a change of the listed titles loads the list.
    // A list with a placeholder loads again.
    let shown: string | null = null;
    const load = async () => {
      const run = ++latest;
      const decisions = await withoutLibraryTitles(
        data.ports.library,
        (await data.listDecisions()).filter((item) => item.decision === kind),
      );
      const signature = JSON.stringify(decisions);

      if (signature === shown) return;

      const next = await loadList(props, decisions);

      if (!active || run !== latest) return;

      shown = next.every((item) => item.loaded) ? signature : null;
      setItems(next);
    };
    const reload = () => void load().catch(() => {});
    // Titles from the device can be old, so a reconnect reads the same list again.
    const reconnect = () => {
      shown = null;
      reload();
    };
    const stop = data.watch(() => {
      clearTimeout(timer);
      timer = setTimeout(reload, MARK_LISTS_RELOAD_DEBOUNCE_MS);
    });
    // The watch reports only changes, so the first load starts here.
    reload();
    window.addEventListener('online', reconnect);

    return () => {
      active = false;
      window.removeEventListener('online', reconnect);
      clearTimeout(timer);
      stop();
    };
  }, [kind, category, data]);

  /** Reports a failed write of a list action. */
  const save = (task: Promise<unknown>) =>
    void task.catch(() => toast(t('quickMarkingPageSaveFailed'), true));
  /**
   * Runs a choice of the details, which are closed already. A failed choice opens them again with
   * Retry, unless the owner opened another title.
   */
  const choose = (item: ListedDecision, choice: () => Promise<boolean>) => {
    setFailures((current) => new Map([...current].filter(([key]) => key !== item.key)));
    void choice().then(
      (changed) => {
        if (!changed) toast(t('quickMarkingPageInLibrary'), true);
      },
      () => {
        toast(t('quickMarkingPageSaveFailed'), true);
        setFailures((current) => new Map(current).set(item.key, () => choose(item, choice)));
        setDetailsKey((current) => current ?? item.key);
      },
    );
  };
  const decide = (item: ListedDecision, decision: MarkDecisionKind) =>
    choose(item, () => decideListedTitle(data.ports, keyOf(item), decision));
  /** Adds the title to the library, which replaces its private decision. */
  const add = (item: ListedDecision, status: Status | null) => {
    const { releaseState, snapshot: facts } = item;
    const context = { category, releaseState, facts };
    const values: MarkEntryValues =
      status === null ? seenEntryValues(context, null) : statusEntryValues(context, status, null);

    choose(item, () => addListedTitle(data.ports, adding.current, keyOf(item), category, values));
  };

  return (
    <>
      <MarkPrivateList
        kind={kind}
        category={category}
        items={items}
        onBack={onBack}
        onDetails={setDetailsKey}
        onRestore={(key) => {
          const item = items.find((candidate) => candidate.key === key);

          if (item) {
            save(data.ports.decisions.write(keyOf(item), null));
          }
        }}
      />
      {details && (
        <MarkTitleHost
          snapshot={details.snapshot}
          status={null}
          decision={kind}
          // Restore in the list clears the decision.
          clearable={false}
          // A franchise has no single title to mark, and a placeholder has no known category,
          // so their panel only shows the facts.
          disabled={details.subjectKind === MarkSubjectKind.Franchise || !details.loaded}
          onClose={() => setDetailsKey(null)}
          failed={failures.has(details.key)}
          onRetry={() => failures.get(details.key)?.()}
          onSeen={() => add(details, null)}
          onStatus={(status) => add(details, status)}
          onClear={() => {}}
          onNotSeen={() => decide(details, MarkDecisionKind.Skipped)}
          onDontRemember={() => decide(details, MarkDecisionKind.Unsure)}
        />
      )}
    </>
  );
}
