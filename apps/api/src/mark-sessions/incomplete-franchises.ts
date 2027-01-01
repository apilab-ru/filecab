import { Category, type IncompleteFranchise } from '@filecab/contracts';
import { Prisma, type PrismaClient } from '../generated/prisma/client';
import {
  MARK_QUEUE_ANIME_FRANCHISE_PREFIX,
  MARK_QUEUE_EXCLUDED_KINDS,
  MARK_QUEUE_FILM_COLLECTION_PREFIX,
} from '../mark-queue/models/queue-build';
import { MARK_SESSION_RELEASED_SQL } from './session-queue-store';

/** Tells in SQL whether the catalog item `c` is an anime franchise member or a collection film. */
const INCOMPLETE_FRANCHISE_KIND_SQL = Prisma.sql`(
  (c."category" = ${Category.Anime} AND starts_with(c."franchise", ${MARK_QUEUE_ANIME_FRANCHISE_PREFIX}))
  OR (c."category" = ${Category.Films}
    AND starts_with(c."franchise", ${MARK_QUEUE_FILM_COLLECTION_PREFIX})))`;

/**
 * Returns the owner's handled anime franchises and film collections with at least one released
 * member without an active entry. The members are the released items without adult, music and
 * promo titles, in release order. The entries are the owner's active entries of the franchise.
 */
export function loadIncompleteFranchises(
  database: Pick<PrismaClient, '$queryRaw'>,
  ownerId: string,
): Promise<IncompleteFranchise[]> {
  return database.$queryRaw<IncompleteFranchise[]>`
    WITH "owned" AS (
      SELECT c."category", c."franchise", array_agg(e."id"::text ORDER BY e."id") AS "entryIds"
      FROM "LibraryEntry" e JOIN "CatalogItem" c ON c."id" = e."catalogId"
      WHERE e."ownerId" = ${ownerId}::uuid AND NOT e."deleted" AND ${INCOMPLETE_FRANCHISE_KIND_SQL}
      GROUP BY c."category", c."franchise"
    )
    SELECT o."category", o."franchise", m."memberIds", o."entryIds"
    FROM "owned" o
    CROSS JOIN LATERAL (
      SELECT array_agg(c."id"::text
          ORDER BY c."releaseDate" NULLS LAST, c."year" NULLS LAST, c."id") AS "memberIds",
        bool_or(NOT EXISTS (
          SELECT 1 FROM "LibraryEntry" x
          WHERE x."ownerId" = ${ownerId}::uuid AND NOT x."deleted" AND x."catalogId" = c."id"))
          AS "missing"
      FROM "CatalogItem" c
      WHERE c."franchise" = o."franchise" AND c."category" = o."category"
        AND ${MARK_SESSION_RELEASED_SQL} AND NOT c."isAdult"
        AND COALESCE(c."shikimoriKind", '') <> ALL(${[...MARK_QUEUE_EXCLUDED_KINDS]}::text[])
    ) m
    WHERE m."missing"
    ORDER BY o."category", o."franchise"`;
}
