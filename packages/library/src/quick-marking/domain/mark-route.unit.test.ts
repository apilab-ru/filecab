import { Category, MarkDecisionKind, MarkPeriodPreset } from '@filecab/contracts';
import { describe, expect, test } from 'vitest';
import {
  periodDecade,
  readMarkList,
  readMarkRequest,
  writeMarkFilters,
  periodContainsYear,
} from './mark-route';

describe('mark route', () => {
  test('reads the period, genre and country, and ignores a country for Anime', () => {
    const parameters = new URLSearchParams('period=1994&genre=drama&country=FR');

    expect(readMarkRequest(Category.Films, parameters)).toEqual({
      category: Category.Films,
      period: '1994',
      genre: 'drama',
      country: 'FR',
    });
    expect(readMarkRequest(Category.Anime, parameters).country).toBeNull();
  });

  test('a period that no chip selects is All years', () => {
    for (const period of ['1960s', '1995s', '1950', 'soon'])
      expect(readMarkRequest(Category.Tv, new URLSearchParams({ period })).period).toBe(
        MarkPeriodPreset.All,
      );
  });

  test('switching a private list preserves the paused queue filters and view', () => {
    const original = new URLSearchParams('period=1990s&genre=drama&view=cards');
    const request = readMarkRequest(Category.Anime, original);
    const skipped = writeMarkFilters(original, { ...request, list: MarkDecisionKind.Skipped });
    const unsure = writeMarkFilters(skipped, { ...request, list: MarkDecisionKind.Unsure });
    const queue = writeMarkFilters(unsure, { ...request, list: null });

    expect(readMarkList(skipped)).toBe(MarkDecisionKind.Skipped);
    expect(readMarkList(unsure)).toBe(MarkDecisionKind.Unsure);
    expect(readMarkRequest(Category.Anime, unsure)).toEqual(request);
    expect(queue.toString()).toBe(original.toString());
  });

  test('writes only the filters that differ from the defaults', () => {
    const written = writeMarkFilters(new URLSearchParams('view=cards&genre=drama'), {
      period: '1990s',
      genre: null,
      country: null,
    });

    expect(written.toString()).toBe('view=cards&period=1990s');
    expect(periodDecade('1994')).toBe(1990);
  });
});

test('a period contains the years of its preset, decade or year', () => {
  expect(periodContainsYear(MarkPeriodPreset.All, null)).toBe(true);
  expect(periodContainsYear('1990s', null)).toBe(false);
  expect(periodContainsYear('1990s', 1999)).toBe(true);
  expect(periodContainsYear('1990s', 2000)).toBe(false);
  expect(periodContainsYear('1990', 1990)).toBe(true);
  expect(periodContainsYear('1990', 1991)).toBe(false);
  expect(periodContainsYear(MarkPeriodPreset.Earlier, 1969)).toBe(true);
  expect(periodContainsYear(MarkPeriodPreset.Earlier, 1970)).toBe(false);
});
