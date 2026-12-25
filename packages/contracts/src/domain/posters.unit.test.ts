import { describe, expect, it } from 'vitest';
import { DescriptionSourceKey } from '../models/description-source-key';
import { mergePosterUrl, mergePosterUrlRu, storedPosterPath } from './posters';
import { emptySnapshot, enrichSnapshot, mergeCatalogSnapshots } from './rules';

const tmdb = 'https://image.tmdb.org/t/p/w342/abc.jpg';
const kinopoisk = 'https://st.svc.cdn.yandex.net/poster.jpg';
const stored = storedPosterPath('6f1b9c2e-3a4d-4e5f-8a9b-0c1d2e3f4a5b');
const smotret = 'https://smotret-anime.online/posters/1.jpg';

describe('poster link merge', () => {
  it.each([
    [stored, kinopoisk, kinopoisk],
    [kinopoisk, tmdb, tmdb],
    [tmdb, kinopoisk, tmdb],
    [tmdb, stored, tmdb],
    [tmdb, null, tmdb],
    [null, stored, stored],
    [tmdb, smotret, smotret],
    [smotret, tmdb, smotret],
  ])('keeps the higher rank of posterUrl: %s then %s', (before, incoming, expected) => {
    expect(mergePosterUrl(before, incoming)).toBe(expected);
  });

  it.each([
    [stored, kinopoisk, kinopoisk],
    [kinopoisk, stored, kinopoisk],
    [stored, tmdb, stored],
    [null, tmdb, null],
    [kinopoisk, smotret, smotret],
  ])('keeps the Russia link of posterUrlRu: %s then %s', (before, incoming, expected) => {
    expect(mergePosterUrlRu(before, incoming)).toBe(expected);
  });
});

describe('description source merge', () => {
  const wikipedia = {
    source: DescriptionSourceKey.Wikipedia,
    url: 'https://en.wikipedia.org/wiki/Example',
  };
  const enriched = {
    ...emptySnapshot(),
    descriptions: { ru: 'Старое', en: 'Article' },
    descriptionSources: { en: wikipedia },
  };

  it('keeps the enriched English description over a provider text', () => {
    const provider = { ...emptySnapshot(), descriptions: { ru: 'Новое', en: 'Latin text' } };

    for (const merge of [mergeCatalogSnapshots, enrichSnapshot])
      expect(merge(enriched, provider)).toMatchObject({
        descriptions: { ru: 'Новое', en: 'Article' },
        descriptionSources: { en: wikipedia },
      });
  });

  it('replaces only the languages of an enrichment refresh', () => {
    const next = {
      ...emptySnapshot(),
      descriptions: { en: 'Changed article' },
      descriptionSources: { en: wikipedia },
    };

    expect(mergeCatalogSnapshots(enriched, next).descriptions).toEqual({
      ru: 'Старое',
      en: 'Changed article',
    });
  });

  it('drops the source of a replaced description', () => {
    const before = {
      ...emptySnapshot(),
      descriptions: { ru: 'Из Википедии' },
      descriptionSources: { ru: wikipedia },
    };
    const next = { ...emptySnapshot(), descriptions: { ru: 'От провайдера' } };

    expect(mergeCatalogSnapshots(before, next).descriptionSources).toBeNull();
  });
});
