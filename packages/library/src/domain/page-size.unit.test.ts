import { describe, expect, it } from 'vitest';
import { pageSizeOptions, readPageSize, selectPageSize } from './page-size';

/** Returns the result region height that shows the given complete grid rows. */
function heightFor(rows: number): number {
  return 4 + rows * 194 - 12;
}

/** The height that three quarters of the next row needs. */
const MOST_OF_A_ROW = 12 + 182 * 0.75;

describe('page size', () => {
  it('fills the result region first, then adds one and two rows', () => {
    expect(pageSizeOptions(3, heightFor(2))).toEqual([6, 9, 12]);
    expect(pageSizeOptions(3, heightFor(3))).toEqual([9, 12, 15]);
    expect(pageSizeOptions(2, heightFor(2))).toEqual([4, 6, 8]);
    expect(pageSizeOptions(1, heightFor(2))).toEqual([2, 3, 4]);
  });

  it('counts a row that does not fit completely when three quarters of it fit', () => {
    expect(pageSizeOptions(3, heightFor(2) + MOST_OF_A_ROW - 1)).toEqual([6, 9, 12]);
    expect(pageSizeOptions(3, heightFor(2) + MOST_OF_A_ROW)).toEqual([9, 12, 15]);
  });

  it('shows at least one row and at most the catalog API limit', () => {
    expect(pageSizeOptions(3, 100)).toEqual([3, 6, 9]);
    expect(pageSizeOptions(3, 5000)).toEqual([42, 45, 48]);
    expect(pageSizeOptions(1, 50000)).toEqual([48, 49, 50]);
  });

  it('selects the requested size only when it is an option', () => {
    expect(selectPageSize([6, 9, 12], 9).size).toBe(9);
    expect(selectPageSize([6, 9, 12], 8).size).toBe(6);
    expect(selectPageSize([6, 9, 12], null).size).toBe(6);
    expect(readPageSize(new URLSearchParams('size=12'))).toBe(12);
    expect(readPageSize(new URLSearchParams('size=-3'))).toBeNull();
    expect(readPageSize(new URLSearchParams('size=abc'))).toBeNull();
  });
});
