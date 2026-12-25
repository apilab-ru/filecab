import { ENRICHMENT_DESCRIPTION_SOURCES } from '@filecab/contracts';
import { Prisma } from '../generated/prisma/client';

/**
 * The SQL condition of a `CatalogItem` with the alias `c` that has no provider description. An
 * `en` text of the enrichment job is not a provider description.
 */
export const WITHOUT_PROVIDER_DESCRIPTION = Prisma.sql`(
  c."snapshot" #>> '{descriptions,ru}' IS NULL
  AND (
    c."snapshot" #>> '{descriptions,en}' IS NULL
    OR c."snapshot" #>> '{descriptionSources,en,source}'
      IN (${Prisma.join([...ENRICHMENT_DESCRIPTION_SOURCES])})
  )
)`;
