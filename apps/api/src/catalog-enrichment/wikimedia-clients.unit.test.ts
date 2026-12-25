import 'reflect-metadata';
import { ApiErrorCode } from '@filecab/contracts';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, vi } from 'vitest';
import { WikidataClient } from './wikidata-client';
import { WIKIMEDIA_USER_AGENT } from './wikimedia-request';
import { articleTitle, WikipediaClient } from './wikipedia-client';

const options = { timeoutMs: 1000, maxResponseBytes: 262144 };
const lookup = readFileSync(
  resolve(__dirname, '../catalog/fixtures/wikidata/mal-lookup.json'),
  'utf8',
);

test('the lookup keeps every item of a MyAnimeList ID and identifies the application', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response(lookup));

  const matches = await new WikidataClient(options, fetcher).matches([1535, 16498]);

  expect(matches.get(1535)).toEqual([{ itemId: 'Q718624', articleUrl: null }]);
  expect(matches.get(16498)?.map((match) => match.itemId)).toEqual(['Q22126305', 'Q47388290']);
  expect(fetcher.mock.calls[0]![1]?.headers).toMatchObject({
    'user-agent': WIKIMEDIA_USER_AGENT,
  });
});

test('the lookup sends only positive integers to SPARQL', async () => {
  const fetcher = vi.fn<typeof fetch>();
  const client = new WikidataClient(options, fetcher);

  for (const id of [0, -1, 1.5, Number.NaN, '1" }' as unknown as number])
    await expect(client.matches([id])).rejects.toThrow(TypeError);

  await expect(
    client.matches(Array.from({ length: 201 }, (_value, index) => index + 1)),
  ).rejects.toThrow(TypeError);
  expect(fetcher).not.toHaveBeenCalled();
});

test('only English Wikipedia article URLs give a title', () => {
  expect(articleTitle('https://en.wikipedia.org/wiki/Fate%2FZero')).toBe('Fate/Zero');
  expect(articleTitle('http://en.wikipedia.org/wiki/Example')).toBeNull();
  expect(articleTitle('https://ru.wikipedia.org/wiki/Example')).toBeNull();
  expect(articleTitle('https://en.wikipedia.org.example.com/wiki/Example')).toBeNull();
  expect(articleTitle('https://user@en.wikipedia.org/wiki/Example')).toBeNull();
  expect(articleTitle('https://en.wikipedia.org/w/index.php?title=Example')).toBeNull();
});

test('failures map to separate errors', async () => {
  const summary = (response: Response) =>
    new WikipediaClient(options, async () => response).summary('Example');

  await expect(summary(new Response('', { status: 404 }))).resolves.toBeNull();
  await expect(
    summary(new Response('', { status: 429, headers: { 'retry-after': '90' } })),
  ).rejects.toMatchObject({ code: ApiErrorCode.RateLimited, retryAfterSeconds: 90 });
  await expect(summary(new Response('', { status: 503 }))).rejects.toMatchObject({
    code: ApiErrorCode.ProviderUnavailable,
  });
  await expect(summary(new Response('{"type":"standard"}'))).rejects.toMatchObject({
    code: ApiErrorCode.InvalidResponse,
  });
});
