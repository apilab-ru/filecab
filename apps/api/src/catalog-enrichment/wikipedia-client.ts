import type { WikimediaOptions } from './models/wikimedia-options';
import type { WikipediaSummary } from './models/wikipedia-summary';
import { requestWikimedia, validateResponse, WikimediaService } from './wikimedia-request';
import { WikipediaSummaryDto } from './wikipedia.dto';

const ARTICLE_ORIGIN = 'https://en.wikipedia.org';

const ARTICLE_PATH = '/wiki/';

/**
 * Returns the title of an `https://en.wikipedia.org/wiki/…` article URL, or null for another URL.
 */
export function articleTitle(articleUrl: string): string | null {
  try {
    const url = new URL(articleUrl);

    if (
      url.origin !== ARTICLE_ORIGIN ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !url.pathname.startsWith(ARTICLE_PATH)
    )
      return null;

    return decodeURIComponent(url.pathname.slice(ARTICLE_PATH.length)) || null;
  } catch {
    return null;
  }
}

/** Reads article leads through the English Wikipedia REST summary route. */
export class WikipediaClient {
  constructor(
    private readonly options: WikimediaOptions,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  /** Returns the summary of an article title, or null when the page does not exist. */
  async summary(title: string): Promise<WikipediaSummary | null> {
    const url = new URL(`/api/rest_v1/page/summary/${encodeURIComponent(title)}`, ARTICLE_ORIGIN);
    const body = await requestWikimedia(
      WikimediaService.Wikipedia,
      url,
      'application/json',
      this.options,
      this.fetcher,
    );

    if (body === null) return null;

    const summary = validateResponse(WikimediaService.Wikipedia, body, WikipediaSummaryDto);

    return {
      itemId: summary.wikibase_item ?? null,
      type: summary.type,
      extract: summary.extract.trim(),
    };
  }
}
