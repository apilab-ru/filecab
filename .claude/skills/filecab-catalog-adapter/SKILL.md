---
name: filecab-catalog-adapter
description: How to build or change a Filecab catalog provider adapter (TMDB, Kinopoisk Dev, Smotret Anime, enrichment clients) in apps/api/src/catalog. Use when you add a provider, normalize provider records, map genres or write adapter tests.
---

# Catalog adapter

The rules are in `specs/catalog-spec.md` and the provider spec, for example `specs/integration-smotret-anime-spec.md`. This page is the build checklist. Examples: `apps/api/src/catalog/smotret-anime.adapter.ts` and `kinopoisk-dev.adapter.ts`.

## Shape

- Implement `CatalogSearchAdapter` from `catalog-search.service.ts`: `capability`, `schemaVersion`, `search`, and optional `details` and `resolveReference`.
- Advertise only the operations and filters that are wired and verified. Reject the others with an explicit capability error.
- Put provider DTOs in `<provider>.dto.ts` with class-validator. Validate each response with a `validateResponse` helper, like the Smotret adapter. No Zod.
- Keep fixed lists (fields, types, genre crosswalks) as module-level constants.

## Requests

- Use the origin and key from `environment.ts`. Never fetch a URL from user input or a provider payload.
- Apply the timeout, the response size limit (`readJson` with `maxResponseBytes`), retries and `Retry-After`.
- Pace with `PROVIDER_PACE_MS` in `provider-pause.ts`. Share cross-instance rate limits through `ProviderRequestSlot`, like `list-sync/provider-rate-limiter.ts`.
- Map failures to separate errors: unavailable, credentials, quota, capability, missing record, malformed response, timeout.

## Normalization

- References are `{ source, id }` strings. TMDB IDs keep the kind: `movie/603`, `tv/1399`. Never treat equal numbers from two sources as one identity.
- Titles and descriptions are language maps. Fill a language only from a tagged value or by script (Cyrillic `ru`, Latin `en`).
- Unknown numbers are null. Scores are attributed to their source.
- Genres: send `provider:<namespace>:<externalId>` keys. The resolver maps them through `GenreMapping`.
- Poster URLs: HTTPS only, no credentials or fragments.
- Persist each accepted record through `CatalogIdentityService.observe` before you return its catalog ID. A missing field keeps the stored value.

## Tests

- Use recorded fixtures from `apps/api/src/catalog/fixtures/`. No live requests.
- Cover: a full record, missing optional fields, namespace separation, a malformed response, each error mapping, genre keys, and the identity merge with existing references.
- Do not test copies of the implementation.
