# Catalog

## Purpose

This document defines provider-independent discovery and metadata for anime, films and TV.
Integration specs add provider-specific rules. [Library UI](library-ui.md) defines the
catalog screens. [Library API](library-api.md) owns private library access.

## Requirements

### Provider adapters and capabilities

- Configure Smotret and Kinopoisk Dev independently.
- Expose the enabled categories, operations, filters, ordering, reference sources and language support of each provider.
- Report only operations of a verified, wired adapter.
- Reject an unsupported capability explicitly. Never ignore input or simulate success.
- Enable a provider only after you verify its API, credentials, quotas and usage conditions.
- Manual and stored-library CRUD must work when a provider fails.
- Shikimori is a [personal-list sync](integration-shikimori-spec.md) provider. It is not a catalog, search or genre provider.

### Routing

Use the requested enabled provider. Otherwise use the deployment default:

| Category | Default provider |
| -------- | ---------------- |
| Anime    | `smotret`        |
| Films    | `kinopoisk`      |
| TV       | `kinopoisk`      |

A disabled default returns an unavailable error. Never switch providers silently.
One search uses one provider. After a failure, the user can choose another provider.
Automatic aggregation is optional. Provider selection never changes login, ownership or replication.

### Search contract

Input: unchanged query text, category, explicit `en` or `ru` locale, one-based page,
limit 1–50 and advertised filters.

- Reject a missing or unsupported locale.
- Normalize query text only as the provider spec documents.
- Personal status and rating are not catalog filters.

Output: `{ page, results, hasMore, total? }` with internal catalog IDs and namespaced
references. Omit an unknown or inexact total. An empty result and an upstream failure are different results.

### Pagination integrity

- Keep a deterministic order.
- Remove duplicate verified records. Do not merge installments.
- `hasMore` means another deliverable normalized result exists. Get it from continuation data or a bounded lookahead.
- When filtering, track the consumed upstream position separately from display pages. Bounded cached cursor-to-page maps are permitted.
- Invalidate these maps when the query, category, filter, order, provider or locale changes.
- Never skip eligible results. Never show unfiltered totals.
- An unsupported mode or exhausted lookahead returns an explicit limitation. Never return a false end.

### Identity and cross-provider references

- The backend owns `catalogId`. Provider references are unique `{ source, id }` string pairs. See [Provider references](domain-contract.md#provider-references).
- Internal details use `catalogId`. Provider resolution uses the source and the ID. Never accept a provider ID as an internal ID.
- Keep one internal identity across locales and repeated searches.
- A cross-provider link needs an explicit reference of a provider, for example a MyAnimeList ID or a Shikimori link on a Smotret Anime page. Every reference of a provider record identifies the catalog item.
- Numeric equality, one candidate, similar titles and franchise relations are not proof.
- Conflicting references stay as resolution conflicts.

### Installment boundaries

A series, season, film, special, remake and edition with their own provider identity
stay separate catalog records. Format is separate from category: an anime movie stays
anime. A complete series from one provider is not equal to a season from another provider.
Relations describe links. They never merge records. A reference whose catalog item has another
category or granularity is a conflict. Rewatch history and
automatic installment grouping are not in scope.

### Details and safe enrichment

- Upserts must be safe under concurrency.
- A missing field keeps the known value. Removal of a value needs an explicit refresh policy.
- Refresh never changes entry UUIDs or user titles, notes, status, rating, progress or links.
- Refresh never deletes saved entries or snapshots.
- A library entry with a catalog link shows the snapshot of its catalog item. It stores no copy. See [Transactional persistence](library-api.md#transactional-persistence).
- A catalog refresh publishes each active library entry whose stored catalog hash is different from the hash of the catalog snapshot. This is a metadata refresh, not a user edit. Devices get the new snapshot with the next pull.
- A published entry gets a new server version and a change record. Its `updatedAt` does not change. An entry with the same hash keeps its version. Deleted entries do not change.

### Other names

A catalog item keeps the other names of the title that the provider gives, for example
synonyms, abbreviations and other spellings. The names are not in the snapshot, so library
entries and devices do not copy them.

- Smotret Anime gives the other names in `allTitles`. Kinopoisk gives them in `name`, `names` and `alternativeName`.
- A name that is a value of the title map is not an other name. Keep each name once, trimmed and not empty, at most 50 names.
- A provider record with other names replaces the stored names. A record without other names keeps the stored names.
- Only the server uses the names: the catalog match job compares them. Catalog API responses do not include them.

### Normalized media metadata

- Keep category, format, localized titles, aliases, descriptions, poster, year, genres, provider scores and provenance separate.
- Unknown numbers are null.
- Provider scores are attributed. They are never personal ratings or unlabeled popularity.
- Keep declared and available episode counts separate.

### Localization

- Return the requested locale. Titles and descriptions use the language maps in [Titles and descriptions](domain-contract.md#titles-and-descriptions).
- Title fallback: see the title row of [LANG-03](functionality.md#10-english-and-russian). A localized "unavailable" label shows when the snapshot has no title.
- Descriptions and genres use their own fallbacks. See [LANG-03](functionality.md#10-english-and-russian).
- Refreshing one language replaces only the value of that language. It never removes another language or changes user text.
- Machine translation and cross-language search are optional.

### Genres

- Use stable internal IDs, localized labels and explicit provider mappings. Equal labels are not enough.
- Genre labels have the format `{ "ru": "Приключения", "en": "Adventure" }`. Each language is optional. Labels have no provenance.
- Each internal genre has a Russian and an English label. If a translation is not available, both labels use the same text.
- A provider label with the tag `ru` or `en` keeps that language. A label without a tag or with `und` gets its language from the script of the text: Cyrillic is Russian and Latin is English. Do not keep labels in other languages or scripts.
- A snapshot keeps only the keys of its internal genres, for example `["adventure", "comedy"]`. It keeps no labels, IDs or categories.
- `GET /api/v1/catalog/genres` returns all public genres with their keys, IDs, labels and categories. It has no locale parameter. Clients map snapshot keys to labels in the interface language. A key that is not in the list shows the key.
- Clients read the genre list one time in each session and keep the last list in local storage. They show the stored list offline and when the request fails.
- A label change needs no snapshot change. After a change of genre mappings, `POST /api/v1/catalog/admin/refresh/entries` publishes each linked library entry whose stored catalog hash is different. It sends no provider requests. An unchanged entry keeps its version.
- An unknown genre does not reject the record.
- Library filters use genre keys.
- Adapters send provider genre keys, `provider:<namespace>:<external ID>`. Before you store a catalog snapshot, replace each provider key with the key of its internal genre from `GenreMapping`. Use verified and unverified mappings. Operator review can correct a mapping.
- A provider can ignore genre IDs that do not describe a genre. A provider can also convert a subgenre ID to a main genre ID. Keep these rules in the server code.
- Remove an unmapped provider genre from the snapshot. Report it to Sentry one time for each process. The event names the provider and lists the external IDs of all its new unmapped genres.
- An unknown provider genre gets a provider-scoped internal candidate and an unverified mapping.
- A trusted adapter can supply a canonical key only from its curated server-side crosswalk. Never take it from provider text.
- Keep contradictory canonical keys as review conflicts. Do not replace the existing mapping.
- Mark a mapping as verified only after two checks. First, find the external ID in the live provider dictionary or in complete bounded pagination. Second, review the meaning of the provider genre and of the internal genre.
- Keep a mapping unverified when the provider does not return its external ID.
- Refresh and conflict review require an account in `CATALOG_OPERATOR_ACCOUNT_IDS`. The default list is empty. When `NODE_ENV` is `development`, catalog administration routes do not require sign-in.
- Public genre reads are read-only. They can return genres whose mappings still need review.
- Limit response size, item count, elapsed time, concurrency, retries and Retry-After waits by configuration. Return a structured error when a budget is exhausted.

### Provider resilience

- Validate responses. Limit timeouts, sizes, retries and concurrency.
- Obey throttling and Retry-After. Never rotate keys to avoid limits.
- Keep secrets on the server.
- Keep these errors separate: unavailable, credentials, quota, capability, missing record, malformed response, timeout and mapping conflict. Do not show secrets or upstream payloads.

### Search cache

Catalog details by `catalogId` read the catalog item. There is no separate metadata cache.

A cached search page keeps the `catalogId` list of its results in order, the more-results flag,
the optional total and the optional limitation. It does not keep copies of the records.

- A cache hit reads the page and its catalog items in one database query. The results show the
  current catalog items, so a later refresh shows at once.
- When a catalog item of the page no longer exists, the page is a cache miss.
- A cache hit updates the last access time of the page at most once an hour.

The cache key includes provider, reference or query, category, locale, filters, order,
page size, page and adapter schema version. Any change of input gives a separate cache page.

| Setting                     | Value                                                                            |
| --------------------------- | -------------------------------------------------------------------------------- |
| Search freshness            | `CATALOG_SEARCH_CACHE_TTL_SECONDS`, default 86400 (24 h), maximum 2592000 (30 d) |
| Stale fallback after expiry | 24 hours                                                                         |
| Search pages                | 5,000 total, 20 for each request identity                                        |

- A successful empty page replaces the cached page.
- A failed refresh can return an expired page only with a stale marker and the cache time.
- Never use stale data to hide an empty result or an explicit removal.
- Exclude private fields.
- Store the provider with each search page.
- `DELETE /api/v1/catalog/admin/cache` removes the search pages of all providers. The optional `provider` query (`smotret` or `kinopoisk`) removes only that provider. An unknown provider gives a validation error.
- Only an account in `CATALOG_OPERATOR_ACCOUNT_IDS` can clear the cache. A clear does not change catalog identities or owner libraries.

### API boundaries

Catalog pagination is driven by the provider and server. Owner library filters, sort and
pagination run on the client over the complete owner library. The server applies the same
rules to [public library pages](library-api.md#public-library-pages). Document both in Swagger,
including capabilities, provenance, nullable fields and lookup identity. Provider DTOs and
credentials stay on the backend.

## Verification

Use deterministic request and response fixtures. Test identity and upserts, category,
pagination, locale and failures. Authorized live checks add to fixtures. Report them
separately. Fixtures do not prove live availability.
