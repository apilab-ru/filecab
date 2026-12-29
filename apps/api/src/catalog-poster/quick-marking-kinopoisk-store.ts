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
 * no vote read yet, and titles with an old read, with any poster: queue titles and titles without a
 * count, because the queue takes a title without votes only with a franchise. Unread titles come
 * first, then TMDB vote count order, highest first.
 */
export async function selectVoteTitles(database: PrismaClient): Promise<LookupTitle[]> {
  const select = (category: Prisma.Sql, limit: number) => database.$queryRaw<LookupTitle[]>`
    SELECT i."id" AS "catalogId", i."category", t."tmdbId"
    FROM "CatalogItem" i
    ${TMDB_NUMBER_JOIN}
    WHERE NOT i."isAnime" AND ${category}
      AND ((i."kinopoiskVotesAt" IS NULL AND ${KINOPOISK_LINK}) OR (
        i."kinopoiskVotesAt" < now() - ${VOTES_MAX_AGE_DAYS}::int * interval '1 day'
        AND (COALESCE(i."kinopoiskVotes", 0) = 0 OR i."id" = ANY(${QUEUE_IDS}))
      ))
    ORDER BY i."kinopoiskVotesAt" IS NOT NULL, i."tmdbVotes" DESC NULLS LAST, i."id"
    LIMIT ${limit}`;

  const [first] = await select(Prisma.sql`i."category" IN (${Category.Films}, ${Category.Tv})`, 1);

  if (!first) return [];

  return select(Prisma.sql`i."category" = ${first.category}`, LOOKUP_BATCH);
}

/**
 * Notes a vote read and stores the counts above 0. A title without a count keeps its stored value.
 * The vote pass reads all pages of its request, so `everyTitle` notes a read also for a title
 * without a result. Otherwise only a title with a result gets a read. It changes no other field.
 */
export async function storeKinopoiskVotes(
  database: PrismaClient,
  titles: LookupTitle[],
  { votes, matched }: Pick<PosterLookup, 'votes' | 'matched'>,
  everyTitle = false,
): Promise<void> {
  const rows = titles
    .filter(({ tmdbId }) => everyTitle || matched.has(tmdbId))
    .map(({ catalogId, tmdbId }) => ({ catalogId, votes: votes.get(tmdbId) || null }));

  if (rows.length)
    await database.$executeRaw`
      UPDATE "CatalogItem" i
      SET "kinopoiskVotes" = COALESCE(v."votes", i."kinopoiskVotes"), "kinopoiskVotesAt" = now()
      FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS v("catalogId" uuid, "votes" int)
      WHERE i."id" = v."catalogId"`;
}
