import { ReleaseState } from '@filecab/contracts';
import { describe, expect, test } from 'vitest';
import naruto from '../catalog/fixtures/quick-marking-shikimori-graphql-naruto.json';
import { graphqlAnimes } from './shikimori-catalog.client';
import { shikimoriCatalogFields } from './shikimori-catalog-mapping';

const animes = graphqlAnimes(naruto.body);

/** Returns the fixture record of a Shikimori ID. */
function anime(id: string) {
  return animes.find((item) => item.id === id)!;
}

describe('Shikimori catalog fields', () => {
  test('a sequel gets the franchise key, the viewers without planned users and its prequel', () => {
    expect(shikimoriCatalogFields(anime('1735'))).toEqual({
      shikimoriViewers: 168039 + 20033 + 8386 + 5014,
      franchise: 'shikimori:naruto',
      releaseState: ReleaseState.Complete,
      isAdult: false,
      shikimoriKind: 'tv',
      releaseDate: '2007-02-15',
      year: 2007,
      prequelShikimoriIds: ['20'],
    });
  });

  test('a first series has no prequels, and a title without a franchise gets no key', () => {
    expect(shikimoriCatalogFields(anime('20')).prequelShikimoriIds).toEqual([]);
    expect(shikimoriCatalogFields(anime('34691'))).not.toHaveProperty('franchise');
  });

  test('a censored title or the rating rx is adult', () => {
    expect(shikimoriCatalogFields({ ...anime('20'), isCensored: true }).isAdult).toBe(true);
    expect(shikimoriCatalogFields({ ...anime('20'), rating: 'rx' }).isAdult).toBe(true);
  });

  test('the Shikimori status gives the release state', () => {
    expect(shikimoriCatalogFields({ ...anime('20'), status: 'ongoing' }).releaseState).toBe(
      ReleaseState.Airing,
    );
    expect(shikimoriCatalogFields({ ...anime('20'), status: 'anons' }).releaseState).toBe(
      ReleaseState.Announced,
    );
  });

  test('a start date with only a year gives the year and no date', () => {
    const fields = shikimoriCatalogFields({ ...anime('20'), airedOn: { year: 1998, date: null } });

    expect(fields.year).toBe(1998);
    expect(fields).not.toHaveProperty('releaseDate');
  });

  test('missing values give no fields, so the stored values stay', () => {
    expect(
      shikimoriCatalogFields({
        id: '20',
        status: null,
        franchise: null,
        statusesStats: [],
        rating: null,
        isCensored: null,
        related: null,
        airedOn: null,
      }),
    ).toEqual({});
  });

  test('a date outside the calendar and an invalid franchise key give no fields', () => {
    const fields = shikimoriCatalogFields({
      ...anime('20'),
      airedOn: { year: 2023, date: '2023-02-30' },
      franchise: 'x'.repeat(201),
    });

    expect(fields).not.toHaveProperty('releaseDate');
    expect(fields).not.toHaveProperty('franchise');
    expect(
      shikimoriCatalogFields({ ...anime('20'), franchise: 42 as unknown as string }),
    ).not.toHaveProperty('franchise');
  });
});
