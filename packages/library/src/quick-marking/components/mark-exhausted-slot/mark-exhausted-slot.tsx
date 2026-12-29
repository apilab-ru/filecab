import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { MarkPeriodPreset } from '@filecab/contracts';
import { useWorkspace } from '../../../hooks/use-workspace';
import { followingFilters, nextOf, useFollowNext } from '../../domain/mark-next-step';
import { periodContainsYear } from '../../domain/mark-route';
import { MarkExhausted } from '../mark-exhausted/mark-exhausted';
import { MarkExhaustedScope } from '../mark-exhausted/model-mark-exhausted';
import type { MarkExhaustedSlotProps } from './model-mark-exhausted-slot';

/** Shows the end of the period or of the category with the number of library titles of it. */
export function MarkExhaustedSlot({ record }: MarkExhaustedSlotProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const followNext = useFollowNext();
  const { state } = useWorkspace();
  const { category, period, genre, country } = record;
  const following = followingFilters(category, period);
  const marked = state.rows.filter(
    ({ entry }) =>
      !entry.deleted &&
      entry.category === category &&
      periodContainsYear(period, entry.snapshot.year),
  ).length;

  return (
    <MarkExhausted
      scope={
        period === MarkPeriodPreset.All ? MarkExhaustedScope.Category : MarkExhaustedScope.Period
      }
      marked={marked}
      next={nextOf(t, following)}
      onNext={() => {
        if (following) followNext(following, { genre, country });
      }}
      onOpenLibrary={() => navigate(`/library/${category}`)}
    />
  );
}
