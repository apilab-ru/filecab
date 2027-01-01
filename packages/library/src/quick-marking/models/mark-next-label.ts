import type { TFunction } from 'i18next';
import { MarkNextKind, type MarkNext } from './mark-next';

/** Maps the next step to its button label. */
const MARK_NEXT_LABEL_KEYS = {
  [MarkNextKind.Period]: 'quickMarkingStateNextPeriod',
  [MarkNextKind.Category]: 'quickMarkingStateNextCategory',
} as const;

/** Gives the button label of the next step. */
export function markNextLabel(t: TFunction, next: MarkNext): string {
  return t(MARK_NEXT_LABEL_KEYS[next.kind], { name: next.label });
}
