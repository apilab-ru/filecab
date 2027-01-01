import { ReleaseState } from '@filecab/contracts';
import type {
  ShikimoriCatalogFields,
  ShikimoriGraphqlAnime,
  ShikimoriStatusCount,
} from './models/shikimori-catalog';

/** The franchise key prefix of Shikimori franchises. */
export const SHIKIMORI_FRANCHISE_PREFIX = 'shikimori:';

/** The list statuses of the viewer count. `planned` users have not watched the title. */
const SHIKIMORI_VIEWER_STATUSES: ReadonlySet<string> = new Set([
  'completed',
  'watching',
  'dropped',
  'on_hold',
]);

/** Maps the Shikimori anime status to the release state. */
const SHIKIMORI_RELEASE_STATES: Readonly<Record<string, ReleaseState>> = {
  anons: ReleaseState.Announced,
  ongoing: ReleaseState.Airing,
  released: ReleaseState.Complete,
};

/** The Shikimori rating of adult titles. */
const SHIKIMORI_ADULT_RATING = 'rx';

/** Accepts the form of a date, `YYYY-MM-DD`. */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A longer franchise key is not a Shikimori key. The record keeps its stored key. */
const SHIKIMORI_FRANCHISE_MAX_LENGTH = 200;

/** The largest value of the `shikimoriViewers` column, a PostgreSQL integer. */
const SHIKIMORI_VIEWERS_MAX = 2_147_483_647;

/** A longer kind is not a Shikimori kind. */
const SHIKIMORI_KIND_MAX_LENGTH = 40;

/** Converts one anime record to the catalog fields. A missing value gives no field. */
export function shikimoriCatalogFields(anime: ShikimoriGraphqlAnime): ShikimoriCatalogFields {
  const fields: ShikimoriCatalogFields = {};
  const viewers = viewerCount(anime.statusesStats);
  const releaseState =
    typeof anime.status === 'string' && Object.hasOwn(SHIKIMORI_RELEASE_STATES, anime.status)
      ? SHIKIMORI_RELEASE_STATES[anime.status]
      : undefined;
  const releaseDate = calendarDate(anime.airedOn?.date);
  const year = releaseDate ? Number(releaseDate.slice(0, 4)) : calendarYear(anime.airedOn?.year);
  const adult = adultMark(anime);

  if (viewers !== undefined) fields.shikimoriViewers = viewers;

  const franchise = typeof anime.franchise === 'string' ? anime.franchise.trim() : '';

  if (franchise && franchise.length <= SHIKIMORI_FRANCHISE_MAX_LENGTH)
    fields.franchise = SHIKIMORI_FRANCHISE_PREFIX + franchise;

  if (releaseState) fields.releaseState = releaseState;

  if (adult !== undefined) fields.isAdult = adult;

  if (
    typeof anime.kind === 'string' &&
    anime.kind &&
    anime.kind.length <= SHIKIMORI_KIND_MAX_LENGTH
  )
    fields.shikimoriKind = anime.kind;

  if (releaseDate) fields.releaseDate = releaseDate;

  if (year !== undefined) fields.year = year;

  if (Array.isArray(anime.related))
    fields.prequelShikimoriIds = [
      ...new Set(
        anime.related
          .filter((link) => link?.relationKind === 'prequel' && link.anime?.id)
          .map((link) => String(link.anime!.id))
          .filter((id) => /^\d{1,12}$/.test(id)),
      ),
    ];

  return fields;
}

/** Returns a date that exists in the calendar, `YYYY-MM-DD`, or undefined. */
function calendarDate(value: unknown): string | undefined {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return undefined;

  const time = Date.parse(`${value}T00:00:00Z`);

  if (Number.isNaN(time)) return undefined;

  return new Date(time).toISOString().startsWith(value) ? value : undefined;
}

/** Returns a whole year of four digits, or undefined. */
function calendarYear(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1000 && value <= 9999
    ? value
    : undefined;
}

/** Adds the completed, watching, dropped and on hold users. Returns undefined without stats. */
function viewerCount(stats: ShikimoriStatusCount[] | null | undefined): number | undefined {
  if (!Array.isArray(stats) || !stats.length) return undefined;

  const total = stats.reduce(
    (sum, stat) =>
      typeof stat?.status === 'string' &&
      SHIKIMORI_VIEWER_STATUSES.has(stat.status) &&
      Number.isFinite(stat.count)
        ? sum + Math.max(0, Math.trunc(stat.count!))
        : sum,
    0,
  );

  return Math.min(total, SHIKIMORI_VIEWERS_MAX);
}

/**
 * Marks a censored title or a title with the rating `rx` as adult. It is not adult only when
 * Shikimori gives both values. Otherwise the stored value stays.
 */
function adultMark(anime: ShikimoriGraphqlAnime): boolean | undefined {
  if (anime.isCensored === true || anime.rating === SHIKIMORI_ADULT_RATING) return true;

  if (typeof anime.isCensored === 'boolean' && typeof anime.rating === 'string' && anime.rating)
    return false;

  return undefined;
}
