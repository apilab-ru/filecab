import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { Category } from '@filecab/contracts';
import { KinopoiskPosterClient, posterQuery } from './worker-kinopoisk-client';

const fixture = JSON.parse(
  readFileSync(
    join(__dirname, '../catalog/fixtures/quick-marking-kinopoisk-poster-batch.json'),
    'utf8',
  ),
) as { request: { query: { selectFields: string[] } }; body: { docs: object[] } };

/** Looks up the fixture batch with the given results. */
function lookup(docs: object[]) {
  const client = new KinopoiskPosterClient('https://api.poiskkino.dev', 'fixture-key', async () =>
    Response.json({ docs }),
  );

  return client.posters(Category.Films, [27205, 680, 603, 13, 129], new AbortController().signal);
}

test('asks for the recorded fields and maps votes.kp, without anime results', async () => {
  const query = new URLSearchParams(posterQuery(Category.Films, [1]).split('?')[1]);
  const { votes } = await lookup(fixture.body.docs);

  expect(query.getAll('selectFields')).toEqual(fixture.request.query.selectFields);
  expect(votes.get(27205)).toBe(1_140_288);
  expect(votes.get(13)).toBe(1_018_841);
  expect(votes.has(129)).toBe(false);
});

test('a missing or bad count gives no value and keeps the poster', async () => {
  const [first, second] = fixture.body.docs;
  const { links, votes } = await lookup([
    { ...first, votes: { kp: null } },
    { ...second, votes: undefined },
  ]);

  expect([...votes]).toEqual([]);
  expect([...links.keys()].sort()).toEqual([13, 27205]);
});

test('a poster that gives no link still gives the count', async () => {
  const [first, second] = fixture.body.docs;
  const { links, votes, matched } = await lookup([
    { ...first, poster: { url: 'https://image.tmdb.org/t/p/w342/a.jpg' } },
    { ...second, poster: undefined },
  ]);

  expect([...links]).toEqual([]);
  expect([...votes.keys()].sort()).toEqual([13, 27205]);
  expect([...matched].sort()).toEqual([13, 27205]);
});

test('a count of 0 is no count, and two results with one TMDB ID give the higher count', async () => {
  const [first, second] = fixture.body.docs as Array<{ votes: object }>;
  const { votes, matched } = await lookup([
    { ...first, votes: { kp: 0 } },
    { ...first, votes: { kp: 7 } },
    { ...first, votes: { kp: 3 } },
    { ...second, votes: { kp: 0 } },
  ]);

  expect([...votes]).toEqual([[27205, 7]]);
  expect([...matched].sort()).toEqual([13, 27205]);
});
