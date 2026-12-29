import { Category, MarkPeriodPreset } from '@filecab/contracts';
import { describe, expect, test } from 'vitest';
import { followingFilters } from './mark-next-step';

describe('following filters', () => {
  test('a decade or a year goes to the next older decade, then to Earlier, then ends', () => {
    expect(followingFilters(Category.Films, '1990s')).toEqual({ period: '1980s' });
    expect(followingFilters(Category.Films, '1994')).toEqual({ period: '1980s' });
    expect(followingFilters(Category.Films, '1970s')).toEqual({
      period: MarkPeriodPreset.Earlier,
    });
    expect(followingFilters(Category.Films, MarkPeriodPreset.Earlier)).toBeNull();
  });

  test('All years goes to the next category', () => {
    expect(followingFilters(Category.Anime, MarkPeriodPreset.All)).toEqual({
      category: Category.Films,
    });
    expect(followingFilters(Category.Tv, MarkPeriodPreset.All)).toBeNull();
  });
});
