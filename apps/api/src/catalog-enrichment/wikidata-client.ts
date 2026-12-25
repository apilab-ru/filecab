import type { WikidataMatch } from './models/wikidata-match';
import type { WikimediaOptions } from './models/wikimedia-options';
import { WikidataResponseDto } from './wikidata.dto';
import {
  invalidResponse,
  requestWikimedia,
  validateResponse,
  WikimediaService,
} from './wikimedia-request';

const SPARQL_ENDPOINT = 'https://query.wikidata.org/sparql';

/** One SPARQL query names at most this many MyAnimeList IDs. */
export const WIKIDATA_BATCH = 200;

const ITEM_URI = /^https?:\/\/www\.wikidata\.org\/entity\/(Q\d+)$/;

/** Builds the query of the items and English articles of MyAnimeList anime IDs. */
function malQuery(malIds: number[]): string {
  const values = malIds.map((id) => `"${id}"`).join(' ');

  return `SELECT ?mal ?item ?article WHERE {
  VALUES ?mal { ${values} }
  ?item wdt:P4086 ?mal .
  OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }
}`;
}

/** Finds Wikidata items through their MyAnimeList anime ID (P4086). Never searches by title. */
export class WikidataClient {
  constructor(
    private readonly options: WikimediaOptions,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  /** Returns the distinct items of each ID. An ID without an item has no key. */
  async matches(malIds: number[]): Promise<Map<number, WikidataMatch[]>> {
    // The IDs go into the query text, so only positive integers pass.
    if (malIds.length > WIKIDATA_BATCH || !malIds.every((id) => Number.isSafeInteger(id) && id > 0))
      throw new TypeError('Invalid MyAnimeList ID batch');

    const found = new Map<number, WikidataMatch[]>();

    if (!malIds.length) return found;

    const url = new URL(SPARQL_ENDPOINT);
    url.searchParams.set('query', malQuery(malIds));
    url.searchParams.set('format', 'json');
    const body = await requestWikimedia(
      WikimediaService.Wikidata,
      url,
      'application/sparql-results+json',
      this.options,
      this.fetcher,
    );
    const { results } = validateResponse(WikimediaService.Wikidata, body, WikidataResponseDto);

    for (const { mal, item, article } of results.bindings) {
      const itemId = ITEM_URI.exec(item.value)?.[1];

      if (!itemId) throw invalidResponse(WikimediaService.Wikidata);

      const id = Number(mal.value);
      const matches = found.get(id) ?? [];

      if (!matches.some((match) => match.itemId === itemId))
        matches.push({ itemId, articleUrl: article?.value ?? null });

      found.set(id, matches);
    }

    return found;
  }
}
