/** The image host of TMDB posters. TMDB images do not load reliably in Russia. */
export const TMDB_IMAGE_HOST = 'image.tmdb.org';

/** The path prefix of a stored poster file. The client adds the API origin. */
const STORED_POSTER_PREFIX = '/posters/';

/** Smotret Anime image hosts. Their links have the highest rank in both fields. */
const SMOTRET_HOST = /(^|\.)smotret-anime\.(org|online)$/;

/** Kinopoisk image hosts. See specs/catalog-posters.md#poster-links. */
const KINOPOISK_HOST = /(\.svc\.cdn\.yandex\.net|^avatars\.mds\.yandex\.net)$/;

/** Ranks of the link kinds, highest first. See specs/domain-contract.md#posters. */
enum PosterLinkKind {
  Smotret = 'smotret',
  Tmdb = 'tmdb',
  /** A Kinopoisk URL, or the URL of another provider. */
  Provider = 'provider',
  Stored = 'stored',
}

const GLOBAL_RANKS: Readonly<Record<PosterLinkKind, number>> = {
  [PosterLinkKind.Smotret]: 4,
  [PosterLinkKind.Tmdb]: 3,
  [PosterLinkKind.Provider]: 2,
  [PosterLinkKind.Stored]: 1,
};

/** A rank of 0 means that the field never takes the link. */
const RUSSIAN_RANKS: Readonly<Record<PosterLinkKind, number>> = {
  [PosterLinkKind.Smotret]: 3,
  [PosterLinkKind.Tmdb]: 0,
  [PosterLinkKind.Provider]: 2,
  [PosterLinkKind.Stored]: 1,
};

/** Returns the host name of an absolute URL, or an empty string. */
function hostOf(link: string): string {
  try {
    return new URL(link).hostname;
  } catch {
    return '';
  }
}

/** Tells whether a link is on the TMDB image origin. */
export function isTmdbImageUrl(link: string): boolean {
  return hostOf(link) === TMDB_IMAGE_HOST;
}

/** Tells whether a link is on a Kinopoisk image host. */
export function isKinopoiskImageUrl(link: string): boolean {
  return KINOPOISK_HOST.test(hostOf(link));
}

/** Tells whether a link is a stored poster file path. */
export function isStoredPosterPath(link: string): boolean {
  return link.startsWith(STORED_POSTER_PREFIX);
}

/** Builds the stored file path of a catalog item. */
export function storedPosterPath(catalogId: string): string {
  return `${STORED_POSTER_PREFIX}${catalogId}.jpg`;
}

/** Returns a poster URL as the Russia link: null for no link and for a TMDB link. */
export function russianPosterUrl(posterUrl: string | null): string | null {
  return posterUrl && !isTmdbImageUrl(posterUrl) ? posterUrl : null;
}

/** Classifies a poster link for its merge rank. */
function linkKind(link: string): PosterLinkKind {
  if (isStoredPosterPath(link)) return PosterLinkKind.Stored;

  const host = hostOf(link);

  if (host === TMDB_IMAGE_HOST) return PosterLinkKind.Tmdb;

  return SMOTRET_HOST.test(host) ? PosterLinkKind.Smotret : PosterLinkKind.Provider;
}

/** Keeps the stored link unless the incoming link has an equal or higher rank. */
function mergeLink(
  stored: string | null,
  incoming: string | null,
  ranks: Readonly<Record<PosterLinkKind, number>>,
): string | null {
  const rank = incoming ? ranks[linkKind(incoming)] : 0;

  if (!rank) return stored;

  return stored && ranks[linkKind(stored)] > rank ? stored : incoming;
}

/** Applies the merge rule of `posterUrl`. */
export function mergePosterUrl(stored: string | null, incoming: string | null): string | null {
  return mergeLink(stored, incoming, GLOBAL_RANKS);
}

/** Applies the merge rule of `posterUrlRu`. */
export function mergePosterUrlRu(stored: string | null, incoming: string | null): string | null {
  return mergeLink(stored, incoming, RUSSIAN_RANKS);
}
