import { MarkView } from '../../models/mark-page-model';
import { MarkCardsSlot } from '../mark-cards-slot/mark-cards-slot';
import { MarkFeedEnd } from '../mark-feed-end/mark-feed-end';
import { MarkGridSlot } from '../mark-grid-slot/mark-grid-slot';
import { MarkSummarySlot } from '../mark-summary-slot/mark-summary-slot';
import { MarkGridStage, type MarkSessionBodyProps } from './model-mark-session-body';

/** Shows the summary, the Cards feed, the Grid review or the Grid batch of the session. */
export function MarkSessionBody({
  engine,
  titles,
  actions,
  view,
  summary,
  stage,
  anchorKey,
  cardsAnchor,
  onAnchor,
  onRate,
  onOpenTitle,
  onOpenGroup,
  onUndo,
  onEnd,
  onReview,
  onFinish,
  onNextSession,
  onRateAdded,
}: MarkSessionBodyProps) {
  if (summary)
    return (
      <MarkSummarySlot engine={engine} onNextSession={onNextSession} onRateAdded={onRateAdded} />
    );

  const keys = engine.snapshot.items.map((item) => item.key);
  const skippableCount = engine.skippableKeys(keys).length;

  if (view === MarkView.Cards)
    return (
      <MarkCardsSlot
        engine={engine}
        titles={titles}
        actions={actions}
        anchor={cardsAnchor}
        skippableCount={skippableCount}
        onRate={onRate}
        onOpenTitle={onOpenTitle}
        onOpenGroup={onOpenGroup}
        onFinish={onFinish}
      />
    );

  if (stage === MarkGridStage.Review) {
    const progress = engine.progress();

    return (
      <MarkFeedEnd
        answered={progress.answered}
        total={progress.total}
        skippableCount={skippableCount}
        failedCount={engine.snapshot.state.failedKeys.length}
        skippedCount={null}
        onReview={onReview}
        onSkipRemaining={() => void actions.skip(keys)}
        onFinish={onFinish}
      />
    );
  }

  return (
    <MarkGridSlot
      engine={engine}
      titles={titles}
      actions={actions}
      anchorKey={anchorKey}
      onAnchor={onAnchor}
      onOpenTitle={onOpenTitle}
      onOpenGroup={onOpenGroup}
      onUndo={onUndo}
      onEnd={onEnd}
    />
  );
}
