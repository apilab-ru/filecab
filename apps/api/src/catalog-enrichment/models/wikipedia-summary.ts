/** Holds the lead of an English Wikipedia article. */
export interface WikipediaSummary {
  /** The Wikidata item of the article, which can differ after a redirect. */
  itemId: string | null;
  /** The page type, `standard` for an article. */
  type: string;
  extract: string;
}
