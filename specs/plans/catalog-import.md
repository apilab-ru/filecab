# Plan: TMDB provider and full catalog import

## Goal

- Add TMDB as the catalog provider for films and TV. TMDB becomes the default provider of both categories ([Routing](../catalog-spec.md#routing)).
- Import all non-adult TMDB films and TV series into the catalog, in Russian and English.
- Store posters of the most popular TMDB titles in Filecab. Store other TMDB posters on the first request. Do not download a TMDB poster when the catalog item already has a Kinopoisk poster.
- Import all Smotret Anime series into the catalog. Do not download Smotret posters.

## Decisions

The owner made these decisions on 2026-12-22.

| Topic             | Decision                                                                                                                                                   |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TMDB role         | TMDB is the default provider for films and TV. Kinopoisk Dev stays an optional provider.                                                                   |
| Kinopoisk posters | A catalog item with a Kinopoisk poster URL keeps that URL. Filecab does not download a TMDB poster for it.                                                 |
| TMDB import scope | All IDs of the `movie` and `tv_series` daily exports with `adult: false`. The adult export files are not imported.                                         |
| Poster volume     | The server has little disk space. Preload the posters of the most popular titles only. Fetch and store every other poster on the first request.            |
| Smotret import    | A full scan of all series through the documented API, without posters. The owner accepts the terms risk (see [Risks](#risks)). The scan is slow and paced. |

## Assumptions

These items have no owner decision. The plan uses them until the owner changes them.

- **Poster store.** Poster bytes go into a PostgreSQL table `CatalogPoster`, as the owner asked ("save to my db"). The store has one interface, so a later move to files on disk or to a bucket changes one class. Files on disk keep `pg_dump` backups smaller; the owner can choose that instead.
- **Poster size.** Store one size, `w342` (about 25–40 KB). Cards do not need a larger image.
- **Preload count.** `TMDB_POSTER_PRELOAD_MOVIES` default 20,000 and `TMDB_POSTER_PRELOAD_TV` default 5,000, by `popularity` from the daily export. This is about 0.7–1 GB.
- **Storage budget.** `CATALOG_POSTER_MAX_BYTES`, default 5 GB. When the store is full, delete on-demand posters that are least recently used and not linked to a library entry. Never delete preloaded posters or posters of library entries.
- **"On request"** means: a client loads the poster URL of a catalog snapshot. The API reads the stored poster, or fetches it from TMDB, stores it and returns it.
- **Search.** Text search calls TMDB `/3/search/movie` and `/3/search/tv`, then resolves each result to the local catalog item. The import supplies details, so search reads no details for imported titles. Local full-text search is optional and is not in this plan.
- **Anime in TMDB.** TMDB has no anime type. Japanese animation imports as films or TV. TMDB gives no MyAnimeList ID, so these items do not link to Smotret items. This duplicates some anime titles across categories. The owner can later exclude them, for example `original_language = ja` with genre 16 (Animation).
- **Removed TMDB IDs.** An ID that is missing from 3 consecutive daily exports is removed upstream. Delete the catalog item when no library entry links it. Keep a linked item and mark it `removed`.
- **Smotret pace.** 1 request each second, `fields` to reduce the payload, `afterId` paging with `limit=1000` for the list. Details for each series, because `descriptions` and `episodes` are only in detail.

## Risks

- **TMDB caching limit.** The TMDB terms forbid a cache of TMDB content for more than 6 months (section 1.C). Every imported record must be read again within 6 months. The [refresh job](#4-tmdb-changes-and-refresh-jobs) does this. Devices keep snapshot copies in local storage, and the plan does not change that.
- **TMDB commercial use.** The terms forbid commercial use without a written agreement (section 2.A), including advertising revenue. Check this before a public release.
- **TMDB attribution.** The terms require the TMDB logo and the notice "This product uses the TMDB API but is not endorsed or certified by TMDB." Add it to the website footer and to the extension Settings.
- **Smotret terms.** The terms forbid "unauthorized mass data collection" and "excessive load" (section 3). A full scan is mass collection. The owner accepted this risk. Mitigations: documented routes only, a descriptive `User-Agent`, 1 request each second, a stop on HTTP 403 or 429, and an operator switch `SMOTRET_IMPORT_ENABLED` (default `false`). Asking the site owners for permission removes the risk.
- **Disk space.** 1.2M TMDB catalog items with two-language snapshots use about 3–5 GB in PostgreSQL, before posters. Check the free disk space on the server before the first run.

## Design

### TMDB adapter

- Provider key and reference source `tmdb`. The ID keeps the kind: `movie/{id}` or `tv/{id}`. Kinopoisk already writes this format, so a Kinopoisk item with a TMDB reference and the TMDB record become one catalog item through the identity service.
- Authenticate with the read access token in `Authorization: Bearer`. Configure `TMDB_ENABLED`, `TMDB_ACCESS_TOKEN`, `TMDB_API_ORIGIN` (default `https://api.themoviedb.org`) and `TMDB_IMAGE_ORIGIN` (default `https://image.tmdb.org`).
- One detail request for each record: `GET /3/movie/{id}?language=en-US&append_to_response=translations,external_ids`, and the same for `/3/tv/{id}`. `translations` gives the Russian and English title and overview in the same request.
- References: `tmdb`, `imdb` from `external_ids.imdb_id`. TV also gives `tvdb`; keep it only when the domain contract has that source.
- Genres: `provider:tmdb:<genre ID>`, with a curated crosswalk from the dictionaries `/3/genre/movie/list` and `/3/genre/tv/list`. These dictionaries are complete, so the mappings can be verified.
- Scores: `vote_average` and `vote_count` as an attributed TMDB score.
- Episodes: TV `number_of_episodes` is the declared total. Granularity of a TV record is the complete series.
- Rate limit: TMDB allows about 40 requests each second. Filecab uses `TMDB_REQUESTS_PER_SECOND`, default 20, through `ProviderRequestSlot`. Obey HTTP 429 and `Retry-After`.

### Posters

- The snapshot `posterUrl` of a TMDB poster is a stable Filecab URL: `<API origin>/api/v1/catalog/posters/tmdb/w342/<file name>`. The URL does not change when the poster is stored later, so the snapshot hash and the library entries do not change.
- `GET /api/v1/catalog/posters/tmdb/{size}/{file}` returns the stored bytes with `Cache-Control: public, max-age=31536000, immutable`. On a miss, it fetches `TMDB_IMAGE_ORIGIN/t/p/w342/<file>`, checks the content type (`image/jpeg`, `image/png`, `image/webp`) and a size limit of 1 MB, stores it and returns it. Concurrent misses of one file make one upstream request.
- Accept only the `w342` size and file names that match `^[A-Za-z0-9]+\.(jpg|png)$`. The server never fetches another origin.
- A TMDB record never replaces a Kinopoisk poster URL. The snapshot merge keeps an existing `posterUrl` whose host is a Kinopoisk host. Without a poster, use the TMDB URL.
- Smotret keeps the current poster URL behavior. Smotret posters are not downloaded.
- The extension and website CSP `img-src` must allow the API origin.

### Import jobs

Both imports use one durable job model, like `CatalogRefreshJob`: one active job for each provider, a cursor, counts, pauses, a lock and continuation after a restart.

| Provider  | Phase    | Source                                                                     | Cursor                         |
| --------- | -------- | -------------------------------------------------------------------------- | ------------------------------ |
| `tmdb`    | `ids`    | `files.tmdb.org/p/exports/movie_ids_MM_DD_YYYY.json.gz`, `tv_series_ids_…` | Line number in the stored file |
| `tmdb`    | `detail` | One detail request for each ID without a fresh record                      | Last processed external ID     |
| `tmdb`    | `poster` | Top IDs by export `popularity`, without a stored poster                    | Rank                           |
| `smotret` | `list`   | `GET /api/series?afterId=<cursor>&limit=1000&fields=…`                     | Last series ID                 |
| `smotret` | `detail` | `GET /api/series/{id}` for each series without a description or episodes   | Last series ID                 |

- Stream the export file. Do not load the complete file into memory. Skip lines with `adult: true` and `video: true`.
- Store popularity and the export date on a new table `CatalogImportEntry` (`source`, `externalId`, `popularity`, `lastSeenExport`, `fetchedAt`). The detail phase selects IDs from this table, most popular first, so the useful records come in first.
- The detail phase writes through the shared identity service and the genre resolver. It updates linked library entries, as the refresh job does.
- Each failure of one record fails only that record, and goes to Sentry as a warning, as in the [Smotret detail refresh job](../integration-smotret-anime-spec.md#detail-refresh-job).
- Routes: `POST /api/v1/catalog/admin/import` with `{ "provider": "tmdb" | "smotret" }` and `GET /api/v1/catalog/admin/import?provider=…`. Only `CATALOG_OPERATOR_ACCOUNT_IDS` can use them.

Estimated duration: TMDB detail 1.2M requests at 20 each second is about 17 hours. TMDB poster preload 25,000 downloads is about 30 minutes. Smotret about 40 list requests and one detail for each series at 1 each second is about 8–10 hours for 30,000 series.

### Changes and refresh

- Daily: read `/3/movie/changes` and `/3/tv/changes` for the period since the last run (at most 14 days), and refresh each changed ID that is in the catalog. When the gap is longer than 14 days, fall back to the age rule.
- Daily: import the new export file. Add new IDs. Count missing IDs for the [removal rule](#assumptions).
- Age rule: refresh every TMDB record whose `fetchedAt` is older than 150 days, so no record is older than 6 months. This is about 8,000 requests a day.
- When a refreshed record has a new poster file, the snapshot gets the new URL. Delete the old stored poster when no other snapshot uses it.

## Steps

Each step lists the files, the agent and the model. Steps 3, 4 and 6 can run in parallel after step 2.

### 1. Specs

- New `specs/integration-tmdb-spec.md`: configuration, operations, references, genres, posters, import, changes, the 6-month rule and attribution.
- `catalog-spec.md`: TMDB in the provider list, the routing table (films and TV default to `tmdb`), a new section "Full import", the poster store and the cache clear values.
- `integration-smotret-anime-spec.md`: the full import job, its pace and its switch. Keep the terms note.
- `integration-kinopoisk-spec.md`: Kinopoisk is no longer the default. Kinopoisk poster URLs win over TMDB posters.
- `backend.md` and `development.md`: the new environment variables. `library-ui.md`: the TMDB attribution. `roadmap.md`: the open gaps. `index.md`: the new spec.
- Agent: main session. Model: **Opus**. The specs define identity and the terms limits.

### 2. Schema and contracts

- Prisma migration: `CatalogImportJob`, `CatalogImportEntry`, `CatalogPoster` (`key`, `bytes`, `contentType`, `byteSize`, `origin` preload or demand, `createdAt`, `lastAccessedAt`), `CatalogItem.fetchedAt` and `CatalogItem.removed`.
- `packages/contracts`: the `tmdb` provider value and the import job models. No runtime parsers.
- Agent: **general-purpose**, model **Sonnet**.

### 3. TMDB adapter

- `apps/api/src/catalog/tmdb.adapter.ts`, `tmdb.dto.ts` (class-validator), the genre crosswalk, `environment.ts`, the provider registry and routing.
- Tests: normalization fixtures for a film, a series, missing translations, a missing poster, an IMDb reference, and the merge with an existing Kinopoisk item that has a poster.
- Agent: **general-purpose**, model **Opus**. Identity merge with Kinopoisk references.

### 4. Poster store and route

- `apps/api/src/catalog-poster/`: the store interface, the PostgreSQL store, the route, single-flight fetch, the budget and the eviction.
- Extension and website CSP: allow the API origin in `img-src`.
- Tests: hit, miss and store, a rejected file name, a rejected content type, eviction keeps linked and preloaded posters.
- Agent: **general-purpose**, model **Sonnet**. Use **Opus** for the security review of the fetch path.

### 5. Import jobs

- `apps/api/src/catalog-import/`: the job runner, the export stream reader, the TMDB phases, the Smotret phases, the admin controller and the scheduler.
- Tests: integration tests with fixture exports and fixture responses for continuation after restart, pause on 429, failure of one record, removal after 3 exports and the Smotret `afterId` cursor.
- Agent: **general-purpose**, model **Opus**. Durable job state and concurrency.

### 6. TMDB changes and refresh jobs

- Extend `catalog-refresh` with the TMDB changes phase and the age rule.
- Tests: the 14-day limit and the fallback, the age selection.
- Agent: **general-purpose**, model **Sonnet**.

### 7. UI attribution

- `packages/library`, `apps/web`: the TMDB logo and notice in the website footer and in Settings, with the English and Russian strings.
- Agent: **general-purpose**, model **Sonnet**.

### 8. Checks

- Run `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm check:boundaries`, `pnpm test:integration` and `pnpm test:e2e`. Report only failures and counts.
- Agent: **test-runner**, model **Haiku**. Run it after each step for the changed package, and one time at the end.

### 9. Review

- Run `/code-review high` and `/security-review` on the complete diff. Fix the confirmed findings.
- Model: **Opus**.

### 10. Live run

- The owner gets a TMDB read access token, checks the free disk space and runs the TMDB import on the server. Then the poster preload. Then, with `SMOTRET_IMPORT_ENABLED=true`, the Smotret import.
- Check the counts, the Sentry warnings, the database size and the poster store size. Then update the [roadmap](../roadmap.md#known-gaps).

## Model summary

| Step                 | Agent           | Model  | Reason                                   |
| -------------------- | --------------- | ------ | ---------------------------------------- |
| 1. Specs             | Main session    | Opus   | Identity rules and provider terms        |
| 2. Schema, contracts | general-purpose | Sonnet | Migration with existing patterns         |
| 3. TMDB adapter      | general-purpose | Opus   | Identity merge with Kinopoisk references |
| 4. Poster store      | general-purpose | Sonnet | Store, route and eviction                |
| 5. Import jobs       | general-purpose | Opus   | Durable jobs, streams, concurrency       |
| 6. Changes, refresh  | general-purpose | Sonnet | Extends the existing refresh job         |
| 7. UI attribution    | general-purpose | Sonnet | Footer, Settings and strings             |
| 8. Checks            | test-runner     | Haiku  | Runs commands and summarizes failures    |
| 9. Review            | code-review     | Opus   | Fetch path and job state                 |
