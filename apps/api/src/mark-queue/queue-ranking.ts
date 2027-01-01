import { Category, MarkSubjectKind, ReleaseState } from '@filecab/contracts';
import {
  MARK_QUEUE_ANIME_FRANCHISE_PREFIX,
  MARK_QUEUE_CATEGORY_CAPS,
  MARK_QUEUE_DEFAULT_FACTOR,
  MARK_QUEUE_EXCLUDED_KINDS,
  MARK_QUEUE_FACTOR_MIN_TMDB_VOTES,
  MARK_QUEUE_FILM_COLLECTION_PREFIX,
  MARK_QUEUE_SERIES_KIND,
  type QueueCandidate,
  type QueueTile,
} from './models/queue-build';

/** A tile before the ranking. */
type UnrankedTile = Omit<QueueTile, 'rank'>;

/** Tells whether a title never goes to a queue, not even as a franchise member. */
function isExcluded(candidate: QueueCandidate): boolean {
  return candidate.isAdult || MARK_QUEUE_EXCLUDED_KINDS.has(candidate.kind ?? '');
}

/** Returns a positive count, or null for a missing or zero count. */
function positive(value: number | null): number | null {
  return value && value > 0 ? value : null;
}

/** Compares two catalog IDs as text, like the UUID order of the database. */
function compareIds(left: string, right: string): number {
  if (left === right) return 0;

  return left < right ? -1 : 1;
}

/** Compares two optional values, with a missing value last. */
function compareMissingLast<T extends string | number>(left: T | null, right: T | null): number {
  if (left === right) return 0;

  if (left === null) return 1;

  if (right === null) return -1;

  return left < right ? -1 : 1;
}

/** Returns the year of the release date, else the year of the title. */
function releaseYear(candidate: QueueCandidate): number | null {
  return candidate.releaseDate === null
    ? candidate.year
    : Number(candidate.releaseDate.slice(0, 4));
}

/**
 * Orders titles by the first release: by year, then by date. In one year, titles with only a
 * year go after dated titles. Missing values go last. Equal values use the catalog ID.
 */
function chronological(left: QueueCandidate, right: QueueCandidate): number {
  return (
    compareMissingLast(releaseYear(left), releaseYear(right)) ||
    compareMissingLast(left.releaseDate, right.releaseDate) ||
    compareIds(left.id, right.id)
  );
}

/** Returns the values of the lists without duplicates, in their first order. */
function union(lists: string[][]): string[] {
  return [...new Set(lists.flat())];
}

/**
 * Computes the category factor of films or TV series: the median of the Kinopoisk vote count
 * divided by the TMDB vote count, of the titles with both counts and enough TMDB votes.
 */
export function categoryFactor(candidates: readonly QueueCandidate[]): number {
  const ratios = candidates
    .filter(
      (item) =>
        positive(item.kinopoiskVotes) !== null &&
        (item.tmdbVotes ?? 0) >= MARK_QUEUE_FACTOR_MIN_TMDB_VOTES,
    )
    .map((item) => item.kinopoiskVotes! / item.tmdbVotes!)
    .sort((left, right) => left - right);

  if (!ratios.length) return MARK_QUEUE_DEFAULT_FACTOR;

  const middle = Math.floor(ratios.length / 2);

  if (ratios.length % 2) return ratios[middle]!;

  return (ratios[middle - 1]! + ratios[middle]!) / 2;
}

/** Returns the viewers of a film or a TV series: Kinopoisk votes, else TMDB votes by the factor. */
function titleViewers(candidate: QueueCandidate, factor: number): number | null {
  const kinopoisk = positive(candidate.kinopoiskVotes);

  if (kinopoisk !== null) return kinopoisk;

  const tmdb = positive(candidate.tmdbVotes);

  return tmdb === null ? null : tmdb * factor;
}

/** Sorts tiles by viewers, highest first, then by catalog ID, keeps the cap and sets the ranks. */
function rankTiles(category: Category, tiles: UnrankedTile[]): QueueTile[] {
  return tiles
    .sort(
      (left, right) => right.viewers - left.viewers || compareIds(left.catalogId, right.catalogId),
    )
    .slice(0, MARK_QUEUE_CATEGORY_CAPS[category])
    .map((tile, index) => ({ ...tile, rank: index + 1 }));
}

/** Builds the tile of one standalone title. */
function titleTile(
  category: Category,
  candidate: QueueCandidate,
  viewers: number,
  predecessorIds: string[],
): UnrankedTile {
  return {
    category,
    subjectKind: MarkSubjectKind.Title,
    subjectId: candidate.id,
    catalogId: candidate.id,
    memberIds: [],
    year: candidate.year,
    genreKeys: candidate.genreKeys,
    productionCountries: category === Category.Anime ? [] : candidate.productionCountries,
    releaseState: candidate.releaseState,
    viewers,
    predecessorIds,
  };
}

/** Groups titles by their franchise key. Each group is in chronological order. */
function groupByFranchise(
  candidates: readonly QueueCandidate[],
  prefix: string,
): Map<string, QueueCandidate[]> {
  const groups = new Map<string, QueueCandidate[]>();

  for (const candidate of [...candidates].sort(chronological)) {
    if (!candidate.franchise?.startsWith(prefix)) continue;

    const group = groups.get(candidate.franchise) ?? [];
    group.push(candidate);
    groups.set(candidate.franchise, group);
  }

  return groups;
}

/** Returns the earlier films of the TMDB collection of a film, by release date. */
function collectionPredecessors(
  film: QueueCandidate,
  collections: Map<string, QueueCandidate[]>,
): string[] {
  const released = film.releaseDate;

  if (!film.franchise || !released) return [];

  return (collections.get(film.franchise) ?? [])
    .filter((other) => other.releaseDate !== null && other.releaseDate < released)
    .map((other) => other.id);
}

/** Builds the tiles of films or TV series. A film collection stays separate tiles. */
function titleTiles(category: Category, candidates: readonly QueueCandidate[]): UnrankedTile[] {
  const included = candidates.filter((item) => !isExcluded(item));
  const factor = categoryFactor(included);
  const collections =
    category === Category.Films
      ? groupByFranchise(candidates, MARK_QUEUE_FILM_COLLECTION_PREFIX)
      : new Map<string, QueueCandidate[]>();
  const tiles: UnrankedTile[] = [];

  for (const candidate of included) {
    const viewers = titleViewers(candidate, factor);

    if (viewers === null || !candidate.released) continue;

    const predecessors = collectionPredecessors(candidate, collections);
    tiles.push(titleTile(category, candidate, viewers, predecessors));
  }

  return tiles;
}

/** Returns the most viewed title of a list, ties by catalog ID. */
function mostViewed(candidates: QueueCandidate[]): QueueCandidate | undefined {
  return [...candidates].sort(
    (left, right) =>
      (right.shikimoriViewers ?? 0) - (left.shikimoriViewers ?? 0) || compareIds(left.id, right.id),
  )[0];
}

/** Returns the release state of a franchise: airing when a member airs, else complete. */
function franchiseReleaseState(members: QueueCandidate[]): ReleaseState | null {
  if (members.some((item) => item.releaseState === ReleaseState.Airing)) return ReleaseState.Airing;

  if (members.some((item) => item.releaseState === ReleaseState.Complete))
    return ReleaseState.Complete;

  return null;
}

/**
 * Builds the tile of an anime franchise from its members in chronological order. The tile shows
 * the most popular series and the year of the first released series. Without a series, it shows
 * the most popular member and the year of the first released member. Returns null without a
 * released member or without viewers.
 */
function franchiseTile(key: string, members: QueueCandidate[]): UnrankedTile | null {
  const released = members.filter((item) => item.released);
  const viewers = Math.max(0, ...members.map((item) => item.shikimoriViewers ?? 0));

  if (!released.length || viewers <= 0) return null;

  const series = members.filter((item) => item.kind === MARK_QUEUE_SERIES_KIND);
  const shown = mostViewed(series.length ? series : members)!;
  const firstSeries = released.find((item) => item.kind === MARK_QUEUE_SERIES_KIND);
  const memberIds = members.map((item) => item.id);
  const memberSet = new Set(memberIds);

  return {
    category: Category.Anime,
    subjectKind: MarkSubjectKind.Franchise,
    subjectId: key,
    catalogId: shown.id,
    memberIds,
    year: (firstSeries ?? released[0]!).year,
    genreKeys: union(members.map((item) => item.genreKeys)),
    productionCountries: [],
    releaseState: franchiseReleaseState(members),
    viewers,
    predecessorIds: union(members.map((item) => item.prequelIds)).filter(
      (id) => !memberSet.has(id),
    ),
  };
}

/**
 * Builds the anime tiles: one tile for each Shikimori franchise and one for each other title. A
 * franchise with only one title has nothing to choose, so it is a title.
 */
function animeTiles(candidates: readonly QueueCandidate[]): UnrankedTile[] {
  const included = candidates.filter((item) => !isExcluded(item));
  const tiles: UnrankedTile[] = [];
  const grouped = new Set<string>();

  for (const [key, members] of groupByFranchise(included, MARK_QUEUE_ANIME_FRANCHISE_PREFIX)) {
    if (members.length === 1) continue;

    for (const member of members) grouped.add(member.id);

    const tile = franchiseTile(key, members);

    if (tile) tiles.push(tile);
  }

  for (const candidate of included) {
    if (grouped.has(candidate.id)) continue;

    const viewers = positive(candidate.shikimoriViewers);

    if (viewers === null || !candidate.released) continue;

    tiles.push(titleTile(Category.Anime, candidate, viewers, candidate.prequelIds));
  }

  return tiles;
}

/**
 * Builds the ranked base queue of a category from its catalog items. It leaves out unreleased,
 * adult, music and promo titles and titles without viewers, and keeps the category cap.
 */
export function buildCategoryQueue(
  category: Category,
  candidates: readonly QueueCandidate[],
): QueueTile[] {
  const tiles =
    category === Category.Anime ? animeTiles(candidates) : titleTiles(category, candidates);

  return rankTiles(category, tiles);
}
