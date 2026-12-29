import { MARK_SESSION_MAX_ITEMS } from '@filecab/contracts';
import type { TFunction } from 'i18next';
import { MarkNextKind, type MarkNext } from './mark-next';

/** Gives the button label of the next step. */
export function markNextLabel(t: TFunction, next: MarkNext): string {
  if (next.kind === MarkNextKind.Period)
    return t('quickMarkingSummaryNextPeriod', { name: next.label });

  if (next.kind === MarkNextKind.Category)
    return t('quickMarkingSummaryNextCategory', { name: next.label });

  return t('quickMarkingSummaryNextSession', { number: MARK_SESSION_MAX_ITEMS });
}
