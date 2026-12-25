import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Category, emptySnapshot, Granularity } from '@filecab/contracts';
import { afterAll, expect, test } from 'vitest';
import { createDatabaseClient } from '../database/client';
import { CatalogGenreResolver } from './catalog-genre-resolver';
import { CatalogIdentityService } from './catalog-identity.service';
import { normalizeSearchText } from './catalog-item-data';

const database = createDatabaseClient(process.env.DATABASE_URL!);
const identity = new CatalogIdentityService(database, new CatalogGenreResolver(database));
const ids: string[] = [];

/** The backfill statements of the migration, which a new database runs on an empty table. */
const backfill = readFileSync(
  resolve(__dirname, '../../prisma/migrations/20261224000000_catalog_import/migration.sql'),
  'utf8',
)
  .split(/;\n/)
  .filter((statement) => statement.includes('UPDATE "CatalogItem"'));

/** Reads the columns that local search uses. */
async function columns(id: string) {
  return database.catalogItem.findUniqueOrThrow({
    where: { id },
    select: { year: true, format: true, genreKeys: true, searchText: true, snapshot: true },
  });
}

afterAll(async () => {
  await database.catalogItem.deleteMany({ where: { id: { in: ids } } });
  await database.$disconnect();
});

test('the backfill and a snapshot write build the same search columns', async () => {
  const titles = { ru: 'Ёжик в тумане', en: 'Hedgehog in the Fog', fr: 'Le «Hérisson»' };
  const names = ['  ёжик ', 'Йожык'];
  const written = await identity.observe(
    Category.Films,
    Granularity.Film,
    {
      ...emptySnapshot(),
      titles,
      year: 1975,
      posterUrl: 'https://image.tmdb.org/t/p/w342/a.jpg',
      references: [{ source: 'imdb', id: `tt${randomUUID()}` }],
    },
    names,
  );
  const id = randomUUID();
  ids.push(written.catalogId, id);
  // An item as it was before the migration: no new snapshot fields and no search columns.
  const { posterUrlRu, descriptionSources, ...earlier } = written.snapshot;
  await database.catalogItem.create({
    data: {
      id,
      category: Category.Films,
      snapshot: JSON.parse(JSON.stringify(earlier)),
      alternativeTitles: names,
    },
  });

  for (const statement of backfill) await database.$executeRawUnsafe(statement);

  const expected = await columns(written.catalogId);
  expect(await columns(id)).toEqual({
    ...expected,
    snapshot: { ...earlier, posterUrlRu: null, descriptionSources: null },
  });
  expect(expected.searchText.split('\n')).toContain(
    await normalizeSearchText(database, 'ЁЖИК В ТУМАНЕ'),
  );
  expect(expected.searchText.split('\n')).toContain('le <<herisson>>');
  expect(expected).toMatchObject({ year: 1975, format: null, genreKeys: [] });
});

test('a custom merge gets the stored snapshot and the catalog ID', async () => {
  const reference = { source: 'tmdb', id: `movie/${randomUUID()}` };
  const snapshot = { ...emptySnapshot(), year: 2001, references: [reference] };
  const first = await identity.observe(Category.Films, Granularity.Film, snapshot);
  ids.push(first.catalogId);

  const second = await identity.observe(Category.Films, Granularity.Film, snapshot, [], {
    merge: (stored, incoming, catalogId) => ({
      ...incoming,
      year: stored!.year! + 1,
      posterUrlRu: `/posters/${catalogId}.jpg`,
    }),
    popularity: 12.5,
  });

  expect(second.snapshot).toMatchObject({
    year: 2002,
    posterUrlRu: `/posters/${first.catalogId}.jpg`,
  });
  expect(
    await database.catalogItem.findUniqueOrThrow({ where: { id: first.catalogId } }),
  ).toMatchObject({ popularity: 12.5, year: 2002, fetchedAt: null });
});
