import { expect, test } from 'vitest';
import { Category, Status } from '@filecab/contracts';
import { categoryCounts } from './category-counts';

test('counts the titles of each category without hidden and deleted entries', () => {
  expect(
    categoryCounts([
      { category: Category.Anime, status: Status.Process },
      { category: Category.Anime, status: null },
      { category: Category.Anime, status: Status.Hide },
      { category: Category.Films, status: Status.Complete },
      { category: Category.Films, status: Status.Complete, deleted: true },
    ]),
  ).toEqual({ [Category.Anime]: 2, [Category.Films]: 1, [Category.Tv]: 0 });
});
