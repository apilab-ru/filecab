import { MarkPeriodPreset, type MarkPeriod } from '@filecab/contracts';
import type { TFunction } from 'i18next';
import { periodDecade } from './mark-route';

/** Returns the localized name of a period: a preset, a decade or a year. */
export function markPeriodLabel(t: TFunction, period: MarkPeriod): string {
  if (period === MarkPeriodPreset.All) return t('quickMarkingFilterAllYears');

  if (period === MarkPeriodPreset.Earlier) return t('quickMarkingFilterEarlier');

  if (period.endsWith('s'))
    return t('quickMarkingFilterDecade', { decade: periodDecade(period) ?? 0 });

  return period;
}
