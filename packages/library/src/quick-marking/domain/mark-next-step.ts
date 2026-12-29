import {
  Category,
  MarkPeriodPreset,
  type MarkPeriod,
  type MarkSessionRequest,
} from '@filecab/contracts';
import type { TFunction } from 'i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { MarkNextKind, type MarkNext } from '../models/mark-next';
import { markPeriodLabel } from './mark-period-label';
import { MARK_DECADES, periodDecade, writeMarkFilters } from './mark-route';

/** The period or the category that follows exhausted filters. */
export type MarkFollowing = { period: MarkPeriod } | { category: Category };

/**
 * Returns what follows the filters when their queue has no more titles. A decade or a year goes to
 * the next older decade, then to Earlier. All years goes to the next category. Null when nothing
 * follows.
 */
export function followingFilters(category: Category, period: MarkPeriod): MarkFollowing | null {
  if (period === MarkPeriodPreset.All) {
    const categories = Object.values(Category);
    const next = categories[categories.indexOf(category) + 1];

    return next ? { category: next } : null;
  }

  const decade = periodDecade(period);

  if (decade === null) return null;

  const next = MARK_DECADES[MARK_DECADES.indexOf(decade) + 1];

  return { period: next ? `${next}s` : MarkPeriodPreset.Earlier };
}

/** Returns the next step that a button offers for the following filters. */
export function nextOf(t: TFunction, following: MarkFollowing | null): MarkNext | null {
  if (!following) return null;

  if ('period' in following)
    return { kind: MarkNextKind.Period, label: markPeriodLabel(t, following.period) };

  return { kind: MarkNextKind.Category, label: t(following.category) };
}

/** Returns a function that opens the following filters. A next period keeps genre and country. */
export function useFollowNext() {
  const navigate = useNavigate();
  const [parameters, setParameters] = useSearchParams();

  return (
    following: MarkFollowing,
    { genre, country }: Pick<MarkSessionRequest, 'genre' | 'country'>,
  ) => {
    if ('category' in following) navigate(`/mark/${following.category}`);
    else
      setParameters(writeMarkFilters(parameters, { period: following.period, genre, country }), {
        replace: true,
      });
  };
}
