/** Names one Wikidata item of a MyAnimeList ID and its English Wikipedia article. */
export interface WikidataMatch {
  /** The Wikidata item ID, for example `Q718624`. */
  itemId: string;
  /** The `en.wikipedia.org` sitelink of the item, or null. Not validated yet. */
  articleUrl: string | null;
}
