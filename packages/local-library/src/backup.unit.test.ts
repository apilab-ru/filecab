import { describe, expect, it } from 'vitest';
import { BackupValidationError } from '@filecab/contracts';
import { emptySnapshot } from '@filecab/contracts';
import { parseBackup } from './backup';

const first = '10000000-0000-4000-8000-000000000001';
const second = '10000000-0000-4000-8000-000000000002';

/** Creates a valid portable manual entry. */
function entry(entryId: string, link = 'https://example.com/a') {
  return {
    entryId,
    catalogId: null,
    category: 'films',
    userTitle: 'Title',
    status: null,
    rating: 0,
    progress: 0,
    comment: '',
    sources: [
      { originalUrl: link, normalizedUrl: new URL(link).href, policyVersion: 'generic-v1' },
    ],
    snapshot: emptySnapshot(),
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-02T00:00:00.000Z',
  };
}

/** Returns the issue paths of a rejected backup text. */
function issuePaths(value: unknown): unknown[] {
  try {
    parseBackup(typeof value === 'string' ? value : JSON.stringify(value));
  } catch (error) {
    if (error instanceof BackupValidationError) return error.issues.map((issue) => issue.path);
  }

  throw new Error('The backup was accepted');
}

describe('device backup validation', () => {
  it('accepts the current format', () => {
    const backup = { schemaVersion: 1, entries: [entry(first)] };

    expect(parseBackup(JSON.stringify(backup))).toEqual(backup);
  });

  it('keeps unknown progress, null, and still requires the field', () => {
    const backup = { schemaVersion: 1, entries: [{ ...entry(first), progress: null }] };
    const { progress, ...withoutProgress } = entry(first);

    expect(parseBackup(JSON.stringify(backup)).entries[0]!.progress).toBeNull();
    expect(
      parseBackup(JSON.stringify({ schemaVersion: 1, entries: [entry(first)] })).entries[0]!
        .progress,
    ).toBe(0);
    expect(issuePaths({ schemaVersion: 1, entries: [withoutProgress] })).not.toEqual([]);
  });

  it('reads a backup without the newer snapshot fields', () => {
    const { posterUrlRu, descriptionSources, ...snapshot } = emptySnapshot();
    const backup = { schemaVersion: 1, entries: [{ ...entry(first), snapshot }] };

    expect(parseBackup(JSON.stringify(backup)).entries[0]!.snapshot).toEqual(emptySnapshot());
  });

  it('applies the description source rules of the server', () => {
    const backup = (locale: string, source: { source: string; url?: string }) => ({
      schemaVersion: 1,
      entries: [
        {
          ...entry(first),
          snapshot: { ...emptySnapshot(), descriptionSources: { [locale]: source } },
        },
      ],
    });
    const url = 'https://en.wikipedia.org/wiki/Example';

    for (const locale of ['ru', 'en']) {
      expect(issuePaths(backup(locale, { source: 'wikipedia' })).length).toBeGreaterThan(0);
      expect(
        issuePaths(backup(locale, { source: 'wikipedia', url: url.replace('https', 'http') }))
          .length,
      ).toBeGreaterThan(0);

      for (const accepted of [{ source: 'wikipedia', url }, { source: 'smotret' }])
        expect(parseBackup(JSON.stringify(backup(locale, accepted)))).toEqual(
          backup(locale, accepted),
        );
    }
  });

  it('keeps genre keys and rejects the genre objects of earlier backups', () => {
    const backup = (genres: unknown[]) => ({
      schemaVersion: 1,
      entries: [{ ...entry(first), snapshot: { ...emptySnapshot(), genres } }],
    });

    expect(parseBackup(JSON.stringify(backup(['adventure', 'comedy'])))).toEqual(
      backup(['adventure', 'comedy']),
    );
    expect(
      issuePaths(
        backup([
          { genreId: 'g-1', key: 'adventure', labels: { ru: 'Приключения', en: 'Adventure' } },
        ]),
      ).length,
    ).toBeGreaterThan(0);
  });

  it('accepts title and description maps and rejects the lists of earlier backups', () => {
    const backup = (snapshot: Record<string, unknown>) => ({
      schemaVersion: 1,
      entries: [{ ...entry(first), snapshot: { ...emptySnapshot(), ...snapshot } }],
    });
    const maps = backup({
      titles: { en: 'Attack on Titan OAD', ru: 'Атака титанов OVA', 'ja-Latn': 'Shingeki' },
      descriptions: { ru: 'Описание' },
    });
    const provenance = { source: 'x', retrievedAt: '2026-01-01T00:00:00.000Z', verified: true };

    expect(parseBackup(JSON.stringify(maps))).toEqual(maps);
    expect(
      issuePaths(backup({ titles: [{ text: 'Title', language: 'en', provenance }] })).length,
    ).toBeGreaterThan(0);
    expect(issuePaths(backup({ originalTitle: null })).length).toBeGreaterThan(0);
    expect(issuePaths(backup({ titles: { short: 'AoT' } })).length).toBeGreaterThan(0);
    expect(issuePaths(backup({ descriptions: { ja: '説明' } })).length).toBeGreaterThan(0);
  });

  it('accepts source references and rejects the references of earlier backups', () => {
    const backup = (references: unknown[]) => ({
      schemaVersion: 1,
      entries: [{ ...entry(first), snapshot: { ...emptySnapshot(), references } }],
    });
    const current = backup([
      { source: 'imdb', id: 'tt0133093' },
      { source: 'tmdb', id: 'movie/603' },
    ]);
    const provenance = { source: 'x', retrievedAt: '2026-01-01T00:00:00.000Z', verified: true };

    expect(parseBackup(JSON.stringify(current))).toEqual(current);
    expect(
      issuePaths(
        backup([
          { namespace: 'imdb', entity: 'title', id: 'tt1', granularity: 'film', provenance },
        ]),
      ).length,
    ).toBeGreaterThan(0);
    expect(issuePaths(backup([{ source: 'IMDb', id: 'tt1' }])).length).toBeGreaterThan(0);
    expect(issuePaths(backup([{ source: 'imdb', id: '' }])).length).toBeGreaterThan(0);
  });

  it('rejects invalid JSON, old formats and unknown fields', () => {
    expect(issuePaths('{')).toEqual([[]]);
    expect(issuePaths([entry(first)]).length).toBeGreaterThan(0);
    expect(issuePaths({ data: { films: [] } }).length).toBeGreaterThan(0);
    expect(issuePaths({ schemaVersion: 2, entries: [] })).toEqual([['schemaVersion']]);
    expect(
      issuePaths({ schemaVersion: 1, entries: [{ ...entry(first), deleted: false }] }),
    ).toEqual([['entries', 0]]);
  });

  it('reports the index of every invalid entry', () => {
    const paths = issuePaths({
      schemaVersion: 1,
      entries: [
        entry(first),
        { ...entry(second, 'https://example.com/b'), rating: 11 },
        { ...entry(first, 'https://example.com/c'), createdAt: 'yesterday' },
      ],
    });

    expect(paths).toContainEqual(['entries', 1, 'rating']);
    expect(paths).toContainEqual(['entries', 2, 'createdAt']);
  });

  it('rejects repeated identities, shared links and unsafe links', () => {
    const paths = issuePaths({
      schemaVersion: 1,
      entries: [
        entry(first),
        entry(first, 'https://example.com/a'),
        { ...entry(second, 'ftp://example.com/x') },
      ],
    });

    expect(paths).toEqual([
      ['entries', 1, 'entryId'],
      ['entries', 1, 'sources', 0, 'normalizedUrl'],
      ['entries', 2, 'sources', 0, 'originalUrl'],
    ]);
  });
});
