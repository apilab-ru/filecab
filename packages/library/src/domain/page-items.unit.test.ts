import { expect, test } from 'vitest';
import { pageItems } from './page-items';

test('a short page list shows every page', () => {
  expect(pageItems(1, 1)).toEqual([1]);
  expect(pageItems(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
});

test('a long page list keeps the first and last pages and the pages near the current page', () => {
  expect(pageItems(1, 20)).toEqual([1, 2, 3, 4, 5, null, 20]);
  expect(pageItems(4, 20)).toEqual([1, 2, 3, 4, 5, null, 20]);
  expect(pageItems(5, 20)).toEqual([1, null, 4, 5, 6, null, 20]);
  expect(pageItems(17, 20)).toEqual([1, null, 16, 17, 18, 19, 20]);
  expect(pageItems(20, 20)).toEqual([1, null, 16, 17, 18, 19, 20]);
});
