# Catalog

## Purpose

This document defines provider-independent discovery and metadata for anime, films and TV.
Integration specs add provider-specific rules. [Library UI](library-ui.md) defines the
catalog screens. [Library API](library-api.md) owns private library access.
[Catalog posters](catalog-posters.md) owns the poster links and the poster store.

## Requirements

### Provider adapters and capabilities

- Configure Smotret, [TMDB](integration-tmdb-spec.md) and Kinopoisk Dev independently. Kinopoisk Dev is an optional provider.
- Expose the enabled categories, operations, filters, ordering, reference sources and language support of each provider.
- Report only operations of a verified, wired adapter.
- Reject an unsupported capability explicitly. Never ignore input or simulate success.
- Enable a provider only after you verify its API, credentials, quotas and usage conditions.
- Manual and stored-library CRUD must work when a provider fails.
- Shikimori is a [personal-list sync](integration-shikimori-spec.md) provider. It is not a catalog, search, genre or metadata provider.
- A feature spec can use a provider as a source of [feature fields](#feature-fields), also a provider that is not a catalog provider.

### Routing

Use the requested enabled provider. Otherwise use the deployment default:

| Category | Default provider |
| -------- | ---------------- |
| Anime    | `smotret`        |
| Films    | `tmdb`           |
| TV       | `tmdb`           |

Anime comes only from Smotret Anime. TMDB skips anime records.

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

### Local search

`GET /api/v1/catalog/search` searches the local catalog database for all categories. It uses
the input and the output of the [search contract](#search-contract).

- Search reads the columns of `CatalogItem`. There is no separate search table.

| Column           | Value                                                                                           |
| ---------------- | ----------------------------------------------------------------------------------------------- |
| `category`       | The category of the item                                                                        |
| `popularity`     | The provider popularity, or null                                                                |
| `year`           | A copy of the snapshot `year`                                                                   |
| `format`         | A copy of the snapshot `format`                                                                 |
| `genreKeys`      | A copy of the snapshot `genres`                                                                 |
| `searchText`     | The normalized Russian, English, original and romaji titles and the [other names](#other-names) |
| `titleEn`        | The displayed English title of the snapshot, or null                                            |
| `titleRu`        | The displayed Russian title of the snapshot, or null                                            |
| `providerRating` | The average provider rating of the snapshot on a 10-point scale, or null                        |

- The function that writes the snapshot also writes these columns, in the same statement. No other code writes them.
- Normalize the search text and the query in the same way: lowercase, `unaccent`, and `ё` to `е`. Replace each run of white space, non-ASCII punctuation and symbols with one space. The API computes `searchText`. It is not a generated column.
- A match is a trigram similarity or a word prefix. Use a `pg_trgm` GIN index on `searchText`.
- Use a B-tree index on `category`, `popularity` (highest first) and `id` for the filter and the order. It leaves out titles with the anime mark.
- The displayed title follows the LANG-03 title order of the locale. The SQL function `filecab_catalog_title` selects it from the stored snapshot. The public library title order uses the same function.
- The provider rating is the average of the valid provider ratings, the value that the cards show. A title without a valid rating has null.
- The default order: match rank, then `popularity` (highest first, null last), then `catalogId`. The order is deterministic.
- The local search advertises these orders: `year-asc`, `year-desc`, `title-asc`, `title-desc`, `rating-asc` and `rating-desc`. A selected order replaces the default order, also for a text query.
- A selected order puts null values last in both directions. Ties use `catalogId`, ascending.
- The title columns keep the first 256 characters of the title, so that each index entry stays below the B-tree limit of PostgreSQL.
- The title order uses the column of the request locale and the title collation of that locale, `filecab_title_en` or `filecab_title_ru`.
- Each selected order has its own B-tree index on `category`, the sort column and `id`. Each index leaves out titles with the anime mark.
- Filters: category, year range, format and genre keys. The genre filter stays unavailable until the [genre mappings](#genres) are verified.
- Pagination: offset and limit. `total` is exact. `hasMore` comes from one lookahead row.
- The results contain internal catalog IDs and snapshots, as a provider search does.
- Titles with the [anime mark](integration-tmdb-spec.md#anime-rule) are not in the results.
- A local search uses no search cache.
- `GET /api/v1/catalog/capabilities` lists the provider `local` and names it as the default of each category. The local search is always available, also when no provider is enabled. Assumption: the design plan does not give this rule. The [Routing](#routing) table still selects the provider of the search fallback and of the jobs.
- The year filter uses `yearFrom` and `yearTo`. The local search rejects an order that it does not advertise.
- Open decision: the design plan does not say how a request that names a provider works. Assumption: such a request searches that provider directly, with the [search cache](#search-cache).

### Search fallback

This rule keeps titles outside the import reachable.

- When a local search finds no result on page 1, the API searches the default provider of the category one time.
- Decision: when the local search finds only a similar title, there is no fallback for now.
- The fallback stores each accepted result through the identity service and returns the results.
- The fallback uses the [search cache](#search-cache).
- A disabled default provider gives the empty local result, not an error. This is an exception to [Routing](#routing). Assumption: the design plan does not give this rule.
- The fallback sends the selected order only when the provider advertises it. Otherwise the results come in the provider order.
- The TMDB fallback removes anime records and titles with the [anime mark](integration-tmdb-spec.md#anime-rule).
- When `yearFrom` and `yearTo` are equal and the provider has only the `year` filter, send that year as `year`. Another filter that the provider does not support gives the empty local result.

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

Exception: a feature spec can group catalog records for display only. A display group never
merges catalog items or library entries. Each member keeps its catalog record and its own
library entry.

### Details and safe enrichment

- Upserts must be safe under concurrency.
- A missing field keeps the known value. Removal of a value needs an explicit refresh policy.
- Refresh never changes entry UUIDs or user titles, notes, status, rating, progress or links.
- Refresh never deletes saved entries or snapshots.
- A library entry with a catalog link shows the snapshot of its catalog item. It stores no copy. See [Transactional persistence](library-api.md#transactional-persistence).
- A catalog refresh publishes each active library entry whose stored catalog hash is different from the hash of the catalog snapshot. This is a metadata refresh, not a user edit. Devices get the new snapshot with the next pull.
- A published entry gets a new server version and a change record. Its `updatedAt` does not change. An entry with the same hash keeps its version. Deleted entries do not change.
- Never delete a catalog item. A provider record that is no longer available (HTTP 404) keeps its catalog item and its snapshot. Mark the item `upstreamMissing` and stop its refresh.

### Other names

A catalog item keeps the other names of the title that the provider gives, for example
synonyms, abbreviations and other spellings. The names are not in the snapshot, so library
entries and devices do not copy them.

- Smotret Anime gives the other names in `allTitles`. Kinopoisk gives them in `name`, `names` and `alternativeName`.
- TMDB gives them in `alternative_titles`: at most 50 names of at most 200 characters, with the regions `RU` and `US` first. See [TMDB titles](integration-tmdb-spec.md#titles-and-descriptions).
- A name that is a value of the title map is not an other name. Keep each name once, trimmed and not empty: at most 50 names of one record and at most 100 names of one item.
- A matched item keeps the names of all its providers. The import, TMDB and Kinopoisk add the new names after the stored names. A name that a provider removes stays. A title that the merge drops, for example a second Russian title, becomes an other name.
- A Smotret Anime search or detail read with other names replaces the stored names. A record without other names keeps the stored names.
- Only the server uses the names: the catalog match job compares them. Catalog API responses do not include them.

### Normalized media metadata

- Keep category, format, localized titles, aliases, descriptions, poster, year, genres, provider scores and provenance separate.
- Unknown numbers are null.
- Provider scores are attributed. They are never personal ratings or unlabeled popularity.
- Keep declared and available episode counts separate.

### Popularity

- A catalog item keeps the TMDB `popularity`, also an item that came first from Kinopoisk. It is not in the snapshot.
- Each TMDB detail read and each TMDB discover row updates it.
- Popularity is not a provider score. Do not show it as a rating.
- Local search, the poster worker and the import growth use it, highest first. An item without a TMDB match has null popularity and comes last.

### Feature fields

A feature spec can add fields to `CatalogItem`, catalog jobs and catalog routes. The feature spec
owns their values, sources, jobs and routes. These general rules apply:

- A feature field is not in the snapshot. Library entries and devices do not copy it.
- A refresh with a missing value keeps the stored value, as in [Details and safe enrichment](#details-and-safe-enrichment).
- A provider count is not a provider score. Catalog API responses include a feature field only on the routes of its feature spec.
- A feature job is a durable job with a cursor, counts, pauses and a lock, as an [import job](#import-jobs) is. A scheduled feature job follows the [job schedule](#job-schedule) rules. The [admin panel](admin-panel.md#feature-jobs) shows it.
- A feature job uses the request limits of each provider and its share of them. The provider spec lists the shares.

### Localization

- Return the requested locale. Titles and descriptions use the language maps in [Titles and descriptions](domain-contract.md#titles-and-descriptions).
- Title fallback: see the title row of [LANG-03](functionality.md#10-english-and-russian). A localized "unavailable" label shows when the snapshot has no title.
- Descriptions and genres use their own fallbacks. See [LANG-03](functionality.md#10-english-and-russian).
- Refreshing one language replaces only the value of that language. It never removes another language or changes user text.
- Each description language has its own source. See [Description sources](domain-contract.md#description-sources). A refresh from one source replaces only the languages of that source.
- Machine translation and cross-language search are optional.

### Genres

- Use stable internal IDs, localized labels and explicit provider mappings. Equal labels are not enough.
- Genre labels have the format `{ "ru": "Приключения", "en": "Adventure" }`. Each language is optional. Labels have no provenance.
- Each internal genre has a Russian and an English label. If a translation is not available, both labels use the same text.
- A provider label with the tag `ru` or `en` keeps that language. A label without a tag or with `und` gets its language from the script of the text: Cyrillic is Russian and Latin is English. Do not keep labels in other languages or scripts.
- A genre refresh does not change the labels of an existing internal genre.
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
- A mapping is verified after the operator reviews the meaning of the provider genre and of the internal genre. There is no live dictionary check. The provenance records `review: "operator"`.
- Refresh and conflict review require an account in `CATALOG_OPERATOR_ACCOUNT_IDS`. The default list is empty. When `NODE_ENV` is `development`, catalog administration routes do not require sign-in.
- Public genre reads are read-only. They can return genres whose mappings still need review.
- Limit response size, item count, elapsed time, concurrency, retries and Retry-After waits by configuration. Return a structured error when a budget is exhausted.

### Provider resilience

- Validate responses. Limit timeouts, sizes, retries and concurrency.
- Obey throttling and Retry-After. Never rotate keys to avoid limits.
- Keep secrets on the server.
- Keep these errors separate: unavailable, credentials, quota, capability, missing record, malformed response, timeout and mapping conflict. Do not show secrets or upstream payloads.

### Import jobs

An import job fills the local catalog from one provider. The integration specs define the
phases: [TMDB](integration-tmdb-spec.md#partial-import) and
[Smotret Anime](integration-smotret-anime-spec.md#import-job).

- `POST /api/v1/catalog/admin/import` with `{ "provider": "tmdb" }` or `{ "provider": "smotret" }` starts a job. When a job of the provider is active, the route returns the active job.
- `GET /api/v1/catalog/admin/import?provider=…` returns the last job of the provider, or null.
- Only an account in `CATALOG_OPERATOR_ACCOUNT_IDS` can use these routes. See [Genres](#genres) for the development exception.
- One job is active for each provider. The job keeps a cursor, counts, pauses and a lock. It continues after a server restart, as the [Smotret detail refresh job](integration-smotret-anime-spec.md#detail-refresh-job) does.
- The TMDB queue table `CatalogImportEntry` has `source`, `externalId`, `popularity`, `year`, `state` and `fetchedAt`.
- A failure of one record fails only that record. Report it to Sentry as a warning.
- Each record goes through the shared identity service and the genre resolver.
- An import never deletes a catalog item.

### Job schedule

A scheduler in the API starts the daily catalog jobs. A job that is not in this table and not
a scheduled [feature job](#feature-fields) starts only through its admin route. A feature spec
names the start time and the condition of each scheduled feature job.

| Job                                                                            | Start                                                                               | Condition                                                          |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| [TMDB daily update](integration-tmdb-spec.md#partial-updates)                  | Each day at `CATALOG_SCHEDULE_TIME_UTC`                                             | TMDB is enabled and the first scan is complete                     |
| [Smotret new series](integration-smotret-anime-spec.md#new-series)             | Each day at `CATALOG_SCHEDULE_TIME_UTC`                                             | `SMOTRET_IMPORT_ENABLED` is `true` and the last import is complete |
| [Poster worker](catalog-posters.md#poster-worker)                              | Each day at the Kinopoisk budget reset                                              | TMDB is enabled                                                    |
| [Smotret detail refresh](integration-smotret-anime-spec.md#detail-refresh-job) | `CATALOG_REFRESH_INTERVAL_SECONDS` after the last start. This rule does not change. | Smotret is enabled                                                 |

| Variable                    | Rule                                                                                                              |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `CATALOG_SCHEDULE_ENABLED`  | Default `false`. Set `true` in production. `false` stops the daily starts. The detail refresh keeps its own rule. |
| `CATALOG_SCHEDULE_TIME_UTC` | `HH:MM` in UTC. Default `22:00`, 01:00 Moscow time.                                                               |

- The scheduler checks the jobs each minute.
- A job is due when its last scheduled start is before the most recent start time. So a run that a server stop missed starts at the next check.
- Missed days give one run, not one run for each day. The TMDB changes window and the age rule cover the gap.
- The scheduled start uses a unique key of the job and the UTC date. With several instances, only one instance starts the job.
- When a job of the provider is still active at the start time, the scheduler starts no new job. The next day tries again.
- The scheduler never starts the first TMDB scan or a full Smotret import. An operator starts them through the [import route](#import-jobs).
- A job that the scheduler starts is the same durable job as an operator job. It has the same cursor, pauses, lock and counts.
- `GET /api/v1/catalog/admin/import?provider=…` also returns `nextRunAt`, the next scheduled start, or null.

### Search cache

A cached page serves an explicit provider search and the [search fallback](#search-fallback).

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
- `DELETE /api/v1/catalog/admin/cache` removes the search pages of all providers. The optional `provider` query (`smotret`, `tmdb` or `kinopoisk`) removes only that provider. An unknown provider gives a validation error.
- Only an account in `CATALOG_OPERATOR_ACCOUNT_IDS` can clear the cache. A clear does not change catalog identities or owner libraries.

### API boundaries

Catalog pagination is driven by the provider and server. Owner library filters, sort and
pagination run on the client over the complete owner library. The server applies the same
rules to [public library pages](library-api.md#public-library-pages). Document both in Swagger,
including capabilities, provenance, nullable fields and lookup identity. Provider DTOs and
credentials stay on the backend.

## Verification

Use deterministic request and response fixtures. Test identity and upserts, category,
pagination, locale and failures. Test local search with Russian and English titles, `ё`,
typos, other names, the category filter, the deterministic order, `hasMore`, `total` and the
fallback on an empty result. Test that an import continues after a restart and never deletes
an item. Test the schedule with a fake clock: a due job starts one time with two instances, a
missed day starts one run after a restart, an active job blocks the start, and the first scan
never starts on schedule. Authorized live checks add to fixtures. Report them
separately. Fixtures do not prove live availability.
