import { Category } from '@filecab/contracts';
import { Prisma, type PrismaClient } from '../generated/prisma/client';
import { LOOKUP_BATCH, type PosterLookup } from './worker-kinopoisk-client';
import { KINOPOISK_LINK, TMDB_NUMBER_JOIN, type LookupTitle } from './worker-queue';

/** A queue title gets a new vote read after this many days. */
const VOTES_MAX_AGE_DAYS = 90;

/** The catalog IDs of the current quick marking queue: the set of the latest succeeded build. */
const QUEUE_IDS = Prisma.sql`ARRAY(
  SELECT q."catalogId" FROM "MarkQueueItem" q
  WHERE q."buildId" = (
    SELECT j."id" FROM "QuickMarkingJob" j
    WHERE j."job" = 'queue-build' AND j."state" = 'succeeded'
    ORDER BY j."createdAt" DESC LIMIT 1
  )
)`;

/**
 * Selects the titles of one vote pass request, of one category: titles with a Kinopoisk poster and
 * no vote read yet, and queue titles with an old read, with any poster. Unread titles come first,
 * then TMDB vote count order, highest first. It leaves out the titles that got no result in this
 * run.
 */
export async function selectVoteTitles(
  database: PrismaClient,
  unmatchedIds: ReadonlySet<string>,
): Promise<LookupTitle[]> {
  const select = (category: Prisma.Sql, limit: number) => database.$queryRaw<LookupTitle[]>`
    SELECT i."id" AS "catalogId", i."category", t."tmdbId"
    FROM "CatalogItem" i
    ${TMDB_NUMBER_JOIN}
    WHERE NOT i."isAnime" AND ${category}
      AND NOT i."id" = ANY(${[...unmatchedIds]}::uuid[])
      AND ((i."kinopoiskVotesAt" IS NULL AND ${KINOPOISK_LINK}) OR (
        i."kinopoiskVotesAt" < now() - ${VOTES_MAX_AGE_DAYS}::int * interval '1 day'
        AND i."id" = ANY(${QUEUE_IDS})
      ))
    ORDER BY i."kinopoiskVotesAt" IS NOT NULL, i."tmdbVotes" DESC NULLS LAST, i."id"
    LIMIT ${limit}`;

  const [first] = await select(Prisma.sql`i."category" IN (${Category.Films}, ${Category.Tv})`, 1);

  if (!first) return [];

  return select(Prisma.sql`i."category" = ${first.category}`, LOOKUP_BATCH);
}

/**
 * Notes a vote read of each title with a matching result and stores its count above 0. A title
 * without a count keeps its stored value. A title without a result stays unread. It changes no
 * other field. Returns the catalog IDs with a read.
 */
export async function storeKinopoiskVotes(
  database: PrismaClient,
  titles: LookupTitle[],
  { votes, matched }: Pick<PosterLookup, 'votes' | 'matched'>,
): Promise<Set<string>> {
  const rows = titles
    .filter(({ tmdbId }) => matched.has(tmdbId))
    .map(({ catalogId, tmdbId }) => ({ catalogId, votes: votes.get(tmdbId) || null }));

  if (rows.length)
    await database.$executeRaw`
      UPDATE "CatalogItem" i
      SET "kinopoiskVotes" = COALESCE(v."votes", i."kinopoiskVotes"), "kinopoiskVotesAt" = now()
      FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS v("catalogId" uuid, "votes" int)
      WHERE i."id" = v."catalogId"`;

  return new Set(rows.map((row) => row.catalogId));
}
