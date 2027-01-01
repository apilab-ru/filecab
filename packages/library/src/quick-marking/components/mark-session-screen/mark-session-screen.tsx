import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Status, titleFor } from '@filecab/contracts';
import { useInterfacePreferences } from '../../../hooks/use-interface-preferences';
import { useMarkActions } from '../../mark-page/use-mark-actions';
import type { MarkSessionEngine } from '../../session';
import type { MarkCardsAnchor } from '../mark-cards-feed/model-mark-cards-feed';
import { MarkGroup } from '../mark-group/mark-group';
import { MarkProgressBar } from '../mark-progress-bar/mark-progress-bar';
import { MarkRateAfterSeen } from '../mark-rate-after-seen/mark-rate-after-seen';
import { MarkSessionBody } from '../mark-session-body/mark-session-body';
import { MarkGridStage } from '../mark-session-body/model-mark-session-body';
import { MarkTitleHost } from '../mark-title-host/mark-title-host';
import type { MarkSessionScreenProps } from './model-mark-session-screen';

/** Returns the first unanswered item, or the last one of an answered session. */
function resumeKeyOf(engine: MarkSessionEngine): string | null {
  return engine.firstUnansweredKey() ?? engine.snapshot.items.at(-1)?.key ?? null;
}

/**
 * Shows the progress with Undo, then Grid or Cards, the panels and the summary of one session.
 * A view change keeps the session and opens its first unanswered item.
 */
export function MarkSessionScreen({
  engine,
  titles,
  view,
  onNextSession,
  onRateAdded,
}: MarkSessionScreenProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const items = engine.snapshot.items;
  const [anchorKey, setAnchorKey] = useState(() => resumeKeyOf(engine));
  const [cardsAnchor, setCardsAnchor] = useState<MarkCardsAnchor | null>(null);
  const [stage, setStage] = useState(MarkGridStage.Batches);
  const [summary, setSummary] = useState(false);
  const [titleKey, setTitleKey] = useState<string | null>(null);
  const [groupKey, setGroupKey] = useState<string | null>(null);
  const [rateKey, setRateKey] = useState<string | null>(null);
  const actions = useMarkActions(engine, setGroupKey);

  useEffect(() => {
    const key = engine.firstUnansweredKey();
    setAnchorKey(resumeKeyOf(engine));
    setCardsAnchor(key ? { key, focus: false } : null);
  }, [view]);

  /** Reverts the latest operation, or one bulk skip, and returns to its item. */
  const undo = async (skipKey?: string) => {
    const key = await actions.undo(skipKey);

    if (!key) return;

    setSummary(false);
    setStage(MarkGridStage.Batches);
    setAnchorKey(key);
    setCardsAnchor({ key, focus: true });
  };
  /** Leaves the last Grid batch: unanswered items are reviewed before the summary. */
  const end = () => {
    if (engine.firstUnansweredKey()) setStage(MarkGridStage.Review);
    else setSummary(true);
  };
  const itemOf = (key: string | null) => items.find((item) => item.key === key);
  const titleItem = itemOf(titleKey);
  const rateItem = itemOf(rateKey);
  const titleOutcome = titleKey ? engine.outcome(titleKey) : undefined;
  const rated = rateItem ? engine.snapshot.state.entries[rateItem.catalogId] : undefined;
  const rateSnapshot = rateItem ? titles[rateItem.catalogId]?.snapshot : undefined;

  return (
    <>
      <MarkProgressBar
        {...engine.progress()}
        canUndo={engine.canUndo()}
        onUndo={() => void undo()}
      />
      <MarkSessionBody
        engine={engine}
        titles={titles}
        actions={actions}
        view={view}
        summary={summary}
        stage={stage}
        anchorKey={anchorKey}
        cardsAnchor={cardsAnchor}
        onAnchor={setAnchorKey}
        onRate={(key) => {
          void actions.ensureSeen(key).then((marked) => {
            if (marked) setRateKey(key);
          });
        }}
        onOpenTitle={setTitleKey}
        onOpenGroup={setGroupKey}
        onUndo={(skipKey) => void undo(skipKey)}
        onEnd={end}
        onReview={() => {
          setAnchorKey(engine.firstUnansweredKey());
          setStage(MarkGridStage.Batches);
        }}
        onFinish={() => setSummary(true)}
        onNextSession={onNextSession}
        onRateAdded={onRateAdded}
      />
      {titleItem && (
        <MarkTitleHost
          snapshot={titles[titleItem.catalogId]?.snapshot ?? null}
          status={engine.snapshot.state.entries[titleItem.catalogId]?.status ?? null}
          disabled={engine.isPending(titleItem.key)}
          failed={titleOutcome?.failed}
          onClose={() => setTitleKey(null)}
          onRetry={() => actions.retry(titleItem.key)}
          onSeen={() => actions.seen(titleItem.key)}
          onStatus={(status) => actions.setStatus(titleItem.key, status)}
          onWantToWatch={() => actions.wantToWatch(titleItem.key)}
          onNotSeen={() => actions.notSeen(titleItem.key)}
          onDontRemember={() => actions.unsure(titleItem.key)}
        />
      )}
      <MarkGroup
        engine={engine}
        record={engine.snapshot}
        titles={titles}
        itemKey={groupKey}
        onClose={() => setGroupKey(null)}
      />
      {rateItem && (
        <MarkRateAfterSeen
          title={rateSnapshot ? titleFor(rateSnapshot, locale, t('Untitled')).text : t('Untitled')}
          rating={rated?.rating ?? 0}
          watching={rated?.status === Status.Process}
          onClose={() => setRateKey(null)}
          onRate={(score) => actions.rate(rateItem.key, score)}
        />
      )}
    </>
  );
}
