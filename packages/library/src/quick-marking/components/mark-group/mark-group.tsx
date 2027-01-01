import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useInterfacePreferences } from '../../../hooks/use-interface-preferences';
import { useWorkspace } from '../../../hooks/use-workspace';
import { markResultMessageKey } from '../../models/mark-result-messages';
import {
  franchiseSeriesCount,
  MarkActionStatus,
  seenAllSeriesIds,
  type MarkActionResult,
} from '../../session';
import { FranchiseGroupPanel } from '../franchise-group-panel/franchise-group-panel';
import { groupMembers, memberFacts } from './mark-group-members';
import type { MarkGroupProps } from './model-mark-group';

/** Shows the group panel of a franchise item and runs its actions on the session. */
export function MarkGroup({ engine, record, titles, itemKey, onClose }: MarkGroupProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const { toast } = useWorkspace();
  const item = record.items.find((candidate) => candidate.key === itemKey);
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  // The last action of each failed member, for Retry.
  const retries = useRef(new Map<string, () => void>());

  if (!item) return null;

  const facts = memberFacts(item, titles);
  const members = groupMembers(record, item, titles, failed, locale, t('Untitled'));

  /** Returns the status of an action and reports a result that changes nothing. */
  const report = async (action: Promise<MarkActionResult>) => {
    const { status } = await action.catch(() => ({ status: MarkActionStatus.Failed }));
    const message = markResultMessageKey(status);

    if (message) toast(t(message), true);

    return status;
  };
  /** Runs one member action and remembers a failed one. */
  const run = (catalogId: string, action: () => Promise<MarkActionResult>) => {
    const attempt = () => {
      void report(action()).then((status) => {
        setFailed((previous) => {
          const next = new Set(previous);

          if (status === MarkActionStatus.Failed) next.add(catalogId);
          else next.delete(catalogId);

          return next;
        });
      });
    };
    retries.current.set(catalogId, attempt);
    attempt();
  };
  const target = (catalogId: string) => ({ key: item.key, catalogId });
  const lead = titles[item.catalogId]?.snapshot ?? null;

  return (
    <FranchiseGroupPanel
      title={members.find((member) => member.catalogId === item.catalogId)?.title ?? t('Untitled')}
      snapshot={lead}
      members={members}
      seriesCount={franchiseSeriesCount(record, item, facts)}
      bulkSeriesCount={
        engine.isPending(item.key) ? 0 : seenAllSeriesIds(record, item, facts).length
      }
      onSeenAll={() => {
        onClose();
        void report(engine.seenAllSeries(item.key));
      }}
      onNotSeenAll={() => {
        onClose();
        void report(engine.notSeenAllSeries(item.key));
      }}
      onClose={onClose}
      onToggle={(catalogId, checked) =>
        run(catalogId, () =>
          checked ? engine.markSeen(target(catalogId)) : engine.clear(target(catalogId)),
        )
      }
      onDecide={(catalogId, decision) =>
        run(catalogId, () => engine.decide(target(catalogId), decision))
      }
      onRestore={(catalogId) => run(catalogId, () => engine.restore(target(catalogId)))}
      onRetry={(catalogId) => retries.current.get(catalogId)?.()}
    />
  );
}
