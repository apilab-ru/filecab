# Plan: TMDB provider, partial catalog import and local search

## Goal

- Add TMDB as the catalog provider for films and TV. TMDB becomes the default provider of both categories ([Routing](../catalog-spec.md#routing)).
- Import the most relevant TMDB films and TV series first: the most popular titles released in 1980 or later. Import in Russian and English. Do not import all titles, and do not update all titles.
- Skip anime in TMDB. Anime comes only from Smotret Anime.
- Keep two poster links in each snapshot: a global link (TMDB first) and a link that works in Russia (Kinopoisk or a stored file). The client selects one.
- A background worker finds Kinopoisk posters for the most popular titles within the daily limit. When the limit is used up, it downloads the TMDB poster to disk, within a size cap.
- Import Smotret Anime series without posters. Add English descriptions from another source.
- Search the local database for all categories.
- Never delete catalog items.

## Decisions

The owner made these decisions on 2026-12-22 and 2026-12-23.

| Topic             | Decision                                                                                                                                                                                            |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TMDB role         | TMDB is the default provider for films and TV. Kinopoisk Dev stays an optional provider.                                                                                                            |
| Kinopoisk items   | A stored Kinopoisk item that matches a TMDB title keeps its Kinopoisk poster and Russian data. The import adds the English title, the English description, the TMDB poster link and the popularity. |
| Poster links      | Each snapshot has `posterUrl` (global: TMDB, else Kinopoisk, else a stored file) and `posterUrlRu` (Kinopoisk, else a stored file). The client selects the link.                                    |
| Poster worker     | A separate worker takes the most popular titles without a Russia link. It finds Kinopoisk posters within the API limit. Out of limit, it downloads and stores the TMDB poster, within the size cap. |
| Missing in Russia | When a title has no Russia link, the client calls the server. The server downloads and stores the poster and returns the new link. The client updates the item in the result list and the library.  |
| Poster store      | Files on disk, not in the database. The size cap is `CATALOG_POSTER_MAX_BYTES`, default 10 GB.                                                                                                      |
| Import scope      | A partial import, most relevant titles first: the most popular, released in 1980 or later. Non-adult only.                                                                                          |
| Updates           | Partial updates only: changed titles, new releases and the age rule of the TMDB terms. No full update.                                                                                              |
| Anime in TMDB     | Skip anime titles in the TMDB import and in TMDB search fallback.                                                                                                                                   |
| Search            | Search runs on the local database.                                                                                                                                                                  |
| Deletion          | Never delete catalog items. A title that TMDB removes stays in the catalog.                                                                                                                         |
| Smotret import    | A scan of all series through the documented API, without posters. The owner accepts the terms risk (see [Risks](#risks)). The scan is slow and paced.                                               |
| Smotret English   | Smotret gives no English descriptions. Add them from Wikipedia (see [English anime descriptions](#english-anime-descriptions)). Shikimori does not fit: its descriptions are Russian.               |
| Import growth     | The first scan stops at the import limits. After it, the daily job adds the next most relevant titles in small batches.                                                                             |
| Kinopoisk plan    | The free demo plan in development: 200 requests a day. A paid plan can come later. It changes only the day budget setting.                                                                          |
| Source            | Keep TMDB for films and TV.                                                                                                                                                                         |
| Upstream bursts   | A burst of client requests never becomes a burst of upstream requests. The server deduplicates resolve requests and paces TMDB downloads with one shared limiter. Only the worker calls Kinopoisk.  |
| Resolve requests  | No batch. Each visible card sends its own resolve request. About 6 cards show at one time, so the requests run in parallel.                                                                         |

## Live checks

The checks ran on 2026-12-23 with the development keys. They used 3 Kinopoisk requests.

| Check                      | Result                                                                                                                                                |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kinopoisk batch by TMDB ID | Works. Repeated `externalId.tmdb` in `/v1.5/movie`. 250 IDs in one request: 200 OK, about 2 s, 95 KB.                                                 |
| Kinopoisk `limit`          | 1–250. `limit=1000` returns 400 "Значение поля limit должно быть в диапазоне от 1 до 250!". The 400 response also uses one request of the day.        |
| Kinopoisk TMDB IDs         | Bare numbers without the kind. Movie IDs also matched TV series with the same number. Always send `type`, and check the type of each result.          |
| Kinopoisk coverage         | 222 of the 250 most popular TMDB films from 1980 or later have a Kinopoisk poster (89 %). No duplicate TMDB IDs.                                      |
| Kinopoisk poster hosts     | 246 of 250 on `*.svc.cdn.yandex.net`, 1 on `avatars.mds.yandex.net`, 3 on `image.tmdb.org`. A Kinopoisk result with a TMDB host is not a Russia link. |
| Kinopoisk budget           | `GET /v1.5/token` returns `requestsLimit` 200, `requestsRemaining` and `resetAt` 21:00 UTC (00:00 Moscow time).                                       |
| TMDB token                 | Works for discover, details and images.                                                                                                               |
| TMDB anime keyword         | `210024` is `anime`. Verified.                                                                                                                        |
| TMDB discover cap          | The year 2010 has 18,299 films in 915 pages. Discover stops at 500 pages, so a year must split into months.                                           |
| TMDB translations          | The `en` translation of `movie/603` has an empty title, because it equals the original. Use the `title` of the `en-US` request then.                  |
| TMDB `w342` poster         | `movie/603`: 53,670 bytes. 10 GB holds about 190,000 posters.                                                                                         |

## Assumptions

These items have no owner decision. The plan uses them until the owner changes them.

- **First scan size.** `TMDB_IMPORT_MAX_MOVIES` default 100,000 and `TMDB_IMPORT_MAX_TV` default 30,000. The first scan stops at these counts.
- **Daily growth.** After the first scan, the daily job adds `TMDB_IMPORT_DAILY_TITLES` (default 5,000, permitted 1,000–10,000) of the next titles from the queue, most popular first: three films for each series. New releases come first and do not count against these numbers. The growth stops when the queue of titles from 1980 or later is empty.
- **Relevance order.** Popularity from TMDB, highest first. The year filter uses the release date of a film and the first air date of a series.
- **Anime rule.** A TMDB title is anime when it has genre 16 (Animation) and `original_language` is `ja`, or when it has the TMDB keyword `anime` (210024, verified). A Kinopoisk match of type `anime` also marks the title as anime.
- **Poster size.** One size, `w342` (about 50 KB, see [Live checks](#live-checks)). 10 GB holds about 190,000 posters.
- **Search fallback.** When a local search finds nothing, the API searches the default provider of the category one time. It imports the results and returns them. This keeps titles outside the import reachable.
- **PostgreSQL extensions.** Local search uses `pg_trgm` and `unaccent`. The migration creates them. Check that the server database permits `CREATE EXTENSION`.
- **Smotret pace.** 1 request each second, `fields` to reduce the payload, `afterId` paging with `limit=1000` for the list. Details for each series, because `descriptions` and `episodes` are only in detail.

## Risks

- **TMDB 6-month limit.** The TMDB terms forbid a cache of TMDB content for more than 6 months (section 1.C). The owner decided to keep items and not delete them. So the [age rule](#partial-updates) must read each TMDB record again before it is 6 months old. This is a partial update: for 130,000 titles it is about 900 requests a day. Devices keep snapshot copies in local storage, and the plan does not change that.
- **TMDB commercial use.** The terms forbid commercial use without a written agreement (section 2.A), including advertising revenue. Check this before a public release.
- **TMDB attribution.** The terms require the TMDB logo and the notice "This product uses the TMDB API but is not endorsed or certified by TMDB." Add it to the website footer and to Settings.
- **Kinopoisk free plan.** The demo plan permits development and home use only. A public production site needs a paid plan.
- **Image bandwidth.** The TMDB request limit (about 40 each second) applies to the API, not to `image.tmdb.org`. But the TMDB terms forbid excessive bandwidth use (section 1.C), and a mass download from one server IP can be blocked. The [poster design](#posters) paces all downloads in a background queue.
- **Kinopoisk poster rights.** The Kinopoisk Dev terms (оферта §2.5, 19.12.2026) do not license images. Use of an image needs the permission of the rights holder. Hotlinking a Kinopoisk poster URL has this risk too. §5.4 permits storing API data in your own database. §5.3 forbids going around the tariff limits.
- **Smotret terms.** The terms forbid "unauthorized mass data collection" and "excessive load" (section 3). A full scan is mass collection. The owner accepted this risk. Mitigations: documented routes only, a descriptive `User-Agent`, 1 request each second, a stop on HTTP 403 or 429, and an operator switch `SMOTRET_IMPORT_ENABLED` (default `false`).
- **Wikipedia share-alike.** Wikipedia text is CC BY-SA 4.0. Each description needs attribution and a link to the article. A changed text must keep the same license.
- **Disk space.** 130,000 TMDB items with two-language snapshots use about 0.5 GB in PostgreSQL. Posters use up to the 10 GB cap. Check the free disk space before the first run.

## Alternatives to TMDB

The research read the license pages on 2026-12-23. Only Wikidata and Wikipedia permit permanent storage and commercial use with no conditions on time.

| Source                   | License        | Bulk data                         | Storage                                 | Commercial use        | Russian and English text                        | Posters                               | Fit                                                        |
| ------------------------ | -------------- | --------------------------------- | --------------------------------------- | --------------------- | ----------------------------------------------- | ------------------------------------- | ---------------------------------------------------------- |
| TMDB                     | API terms      | Daily ID exports                  | 6 months at most                        | No, without agreement | Yes                                             | Yes                                   | Best data. Limits on time and commercial use.              |
| Wikidata                 | CC0            | Weekly dumps, SPARQL              | No limit                                | Yes                   | Labels, short descriptions                      | No (Commons files have own licenses)  | Identity and IDs (IMDb, TMDB, Kinopoisk, MAL). No posters. |
| Wikipedia                | CC BY-SA 4.0   | Dumps, REST summary               | No limit, attribution and share-alike   | Yes, with conditions  | Yes, separate articles                          | No                                    | Descriptions only.                                         |
| Kinopoisk Dev, paid plan | Оферта         | API within the tariff             | Permitted in your database (§5.4)       | Permitted by tariff   | Russian. English names, no English descriptions | URLs only, images not licensed (§2.5) | Russian data and poster URLs.                              |
| TVmaze                   | CC BY-SA 4.0   | `/shows` index, 250 for each page | Images can be cached with no time limit | Yes, with attribution | English (Russian not verified)                  | Yes                                   | TV only.                                                   |
| IMDb datasets            | Non-commercial | Daily TSV files                   | Local copies permitted                  | No                    | Titles only, no descriptions                    | No                                    | Not suitable.                                              |
| OMDb                     | CC BY-NC 4.0   | No                                | Not stated                              | No                    | English only                                    | Patrons only                          | Not suitable.                                              |
| TheTVDB                  | Terms not read | Not stated                        | Not stated                              | Paid tier             | Not verified                                    | Not verified                          | Needs a sales contact.                                     |

**Recommendation.** For a personal, non-commercial site, keep TMDB with the age rule. It is the only source with complete ID exports, Russian and English text and posters. To remove the TMDB limits later, use a combination: Wikidata for identity, years and the IMDb, TMDB, Kinopoisk and MAL IDs; Kinopoisk Dev on a paid plan for the Russian text and the poster URLs; Wikipedia for the English descriptions; and TVmaze for English text and posters of TV series. The adapter design below keeps this move possible: identity uses references, and each snapshot field keeps its source.

## Design

### TMDB adapter

- Provider key and reference source `tmdb`. The ID keeps the kind: `movie/{id}` or `tv/{id}`. Kinopoisk already writes this format, so a Kinopoisk item with a TMDB reference and the TMDB record become one catalog item through the identity service.
- Authenticate with the read access token in `Authorization: Bearer`. Configure `TMDB_ENABLED`, `TMDB_ACCESS_TOKEN`, `TMDB_API_ORIGIN` (default `https://api.themoviedb.org`) and `TMDB_IMAGE_ORIGIN` (default `https://image.tmdb.org`).
- One detail request for each record: `GET /3/movie/{id}?language=en-US&append_to_response=translations,external_ids,keywords`, and the same for `/3/tv/{id}`. `translations` gives the Russian and English title and overview. `keywords` gives the anime keyword.
- References: `tmdb` and `imdb` from `external_ids.imdb_id`.
- Genres: `provider:tmdb:<genre ID>`, with a curated crosswalk from `/3/genre/movie/list` and `/3/genre/tv/list`. These dictionaries are complete, so the mappings can be verified.
- Scores: `vote_average` and `vote_count` as an attributed TMDB score. Keep `popularity` on the catalog item for search order. It is not a score.
- Episodes: TV `number_of_episodes` is the declared total. A TV record is the complete series.
- Anime: the adapter rejects an anime record with the reason `skipped-anime`. The import counts it and does not store it.
- Rate limit: TMDB allows about 40 requests each second. Filecab uses `TMDB_REQUESTS_PER_SECOND`, default 20, through `ProviderRequestSlot`. Obey HTTP 429 and `Retry-After`.

### Partial import

The import selects titles through TMDB discover, not through the full ID export. Discover can filter by date and sort by popularity.

- For each year from the current year down to 1980, read `GET /3/discover/movie?primary_release_year=<year>&sort_by=popularity.desc&include_adult=false&without_keywords=210024`, and `GET /3/discover/tv?first_air_date_year=<year>&…` for TV.
- Discover returns at most 500 pages of 20 results for each query. Each year is a separate query, so each year can give up to 10,000 titles. When a year has more titles, split it into months.
- The first scan reads only enough discover pages to fill the import limits. The daily growth reads the next discover pages when the queue has fewer than 7 days of titles.
- Put each ID with its popularity into the queue table `CatalogImportEntry` (`source`, `externalId`, `popularity`, `year`, `state`, `fetchedAt`). Then read the details in popularity order, highest first, until the import limit.
- The import is a durable job, like `CatalogRefreshJob`: one active job for each provider, a cursor, counts, pauses, a lock and continuation after a restart.
- A failure of one record fails only that record. It goes to Sentry as a warning, as in the [Smotret detail refresh job](../integration-smotret-anime-spec.md#detail-refresh-job).
- Routes: `POST /api/v1/catalog/admin/import` with `{ "provider": "tmdb" | "smotret" }` and `GET /api/v1/catalog/admin/import?provider=…`. Only `CATALOG_OPERATOR_ACCOUNT_IDS` can use them.

#### Popularity

- Each catalog item gets `popularity` from TMDB, also an item that came first from Kinopoisk. Each detail read and each discover page updates it.
- The poster worker, the local search order and the growth order use it. Items without a TMDB match have null popularity and come last.

#### Match with stored Kinopoisk items

The catalog already has Kinopoisk items from earlier searches. Before the import writes a TMDB record, it finds the stored item through the identity service:

1. By the `tmdb` reference, `movie/{id}` or `tv/{id}`. Kinopoisk writes this format.
2. Else by the `imdb` reference from `external_ids`.
3. Never by title or year.

| Field                         | Stored Kinopoisk item                   | New TMDB item     |
| ----------------------------- | --------------------------------------- | ----------------- |
| Russian title and description | Keep Kinopoisk. Fill only when missing. | TMDB              |
| English title and description | Add from TMDB                           | TMDB              |
| `posterUrlRu`                 | Keep the Kinopoisk URL                  | Stored file path  |
| `posterUrl`                   | TMDB URL, else keep the Kinopoisk URL   | TMDB URL          |
| Year, genres, episodes        | Keep. Fill only when missing.           | TMDB              |
| References                    | Add `tmdb` and `imdb`                   | `tmdb` and `imdb` |
| `popularity`                  | Add                                     | TMDB              |

- A match with another category or granularity is an identity conflict. Do not merge. Count it and report it to Sentry.
- The job counts `matchedKinopoisk`, `created`, `skippedAnime`, `conflicts` and `failed`.

Estimated duration: about 5,000 discover requests and 130,000 detail requests at 20 each second, about 2 hours.

### Partial updates

| Update     | Schedule | What it reads                                                                                                         |
| ---------- | -------- | --------------------------------------------------------------------------------------------------------------------- |
| Changes    | Daily    | `/3/movie/changes` and `/3/tv/changes` since the last run, at most 14 days. Refresh only IDs that are in the catalog. |
| New titles | Daily    | Discover for the current year and the previous year. Add new IDs to the queue.                                        |
| Growth     | Daily    | The next `TMDB_IMPORT_DAILY_TITLES` titles of the queue, most popular first.                                          |
| Age rule   | Daily    | TMDB records whose `fetchedAt` is older than 150 days.                                                                |
| Library    | Daily    | Linked TMDB titles first in each queue, so library entries stay fresh.                                                |

- When the gap since the last changes run is longer than 14 days, the age rule covers the missing period.
- A record that TMDB no longer returns (HTTP 404) keeps its catalog item and its snapshot. Mark it `upstreamMissing` and stop its refresh. Never delete it. Its age is reported to the operator, because of the [6-month limit](#risks).

### Posters

#### Two links in each snapshot

TMDB images do not load reliably in Russia. So each snapshot keeps two poster links, and the client selects one at display time. A library that a user loads in another country and then opens in Russia still shows posters.

| Field         | Use                         | Value, in order of preference                                |
| ------------- | --------------------------- | ------------------------------------------------------------ |
| `posterUrl`   | Global link, outside Russia | TMDB image URL, else Kinopoisk URL, else stored Filecab file |
| `posterUrlRu` | Link that works in Russia   | Kinopoisk URL, else stored Filecab file                      |

- A TMDB link is the direct URL `https://image.tmdb.org/t/p/w342/<file>`. Filecab does not proxy it.
- A stored file path is `/posters/{catalogId}.jpg`, without the origin and outside `/api/v1`. Static, served from disk. The client adds the API origin. A missing file keeps the path; see [Resolve link](#resolve-link).
- Smotret series use their current poster URL in both fields. Smotret posters are never downloaded.
- A title without any poster has null in both fields.
- `posterUrlRu` changes when the poster worker finds a Kinopoisk link. A download or an eviction does not change it. This changes the snapshot hash, so linked library entries get the new snapshot with the next pull. See [Details and safe enrichment](../catalog-spec.md#details-and-safe-enrichment).

#### Client selection

- The client finds its poster mode one time in each session: it loads one small known TMDB image with a 3-second timeout. Success gives the global mode. Failure gives the Russia mode. Keep the result for the session in memory, and the last result in local storage for the next start.
- Global mode uses `posterUrl`. Russia mode uses `posterUrlRu`.
- When an image fails, the card tries the other link one time, then shows the poster fallback. This covers VPNs and a wrong mode.
- One shared hook `usePosterSource(snapshot)` does this for the library card, the popup card and the entry editor.
- Assumption: the client decides by reachability, not by GeoIP. It needs no GeoIP database and gives the correct result behind a VPN. A server GeoIP hint is optional.

#### Resolve link

Snapshots never keep the resolve route. When a stored file path fails to load, the card sends
`POST /api/v1/catalog/posters/{catalogId}/resolve`. It takes the catalog ID from the path.

1. Each card with a failed stored file sends its own request. A screen shows about 6 cards, so the requests run in parallel. The client sends no batch.
2. The client sends only one request for each catalog item in a session.
3. The server downloads the TMDB poster, stores it on disk and returns `200 { posterUrlRu }`. The card loads the returned link one time.
4. The client replaces the link of the item in the result list and in the library view at once. This is display state, not a user edit. The next pull brings the same link in the snapshot.
5. `202` with `Retry-After` means the download waits in the server queue. The client asks again one time after that wait. `404` means no poster at any source. The client shows the poster fallback.

Server limits:

- **Deduplication in one process.** One promise for each catalog item. Concurrent requests for the same item wait for the same download.
- **Deduplication across instances.** The download claims the `CatalogPoster` row of the item first (insert with the state `downloading` and a lock time). Another instance that finds a fresh claim waits for it and reads the result. An expired claim, older than 30 s, can be taken again.
- **TMDB image limiter.** A global limit for all API instances through `ProviderRequestSlot`: `CATALOG_POSTER_DOWNLOADS_PER_SECOND`, default 4, and at most 4 downloads at the same time. The resolve route and the poster worker share it. The route has priority.
- **Wait.** A request waits at most 10 s for a download slot. Then it gets `202` with `Retry-After: 5`. At most 200 requests wait at the same time. More get `202` at once.
- **Client limit.** At most 120 resolve requests each minute for each IP address and each account. More get `429`.
- **TMDB errors.** On HTTP 429 or 403 from `image.tmdb.org`, stop all downloads for 1 hour, return `202`, and report to Sentry.
- The resolve route never calls Kinopoisk. Kinopoisk lookups run only in the [poster worker](#poster-worker), within the day budget.

#### Poster worker

A separate background worker improves the Russia links in advance, most popular titles first. It uses `CatalogItem.popularity`.

1. Select titles whose `posterUrlRu` is a stored file path without a stored file: library titles first, then popularity.
2. While the Kinopoisk day budget allows, find their Kinopoisk posters in batches of 250: `GET /v1.5/movie?limit=250&type=movie&type=cartoon&externalId.tmdb=<id>…&selectFields=id&selectFields=externalId&selectFields=poster&selectFields=type&notNullFields=poster.url`. Films and TV go in separate batches; TV uses `type=tv-series&type=animated-series`. Use a result only when its `externalId.tmdb` is in the batch, its type matches the category, and its poster host is a Kinopoisk host, not `image.tmdb.org`. A found URL becomes `posterUrlRu`. When the title also has a stored file, delete the file.
3. When the budget is used up, download the TMDB poster and store it, at the pace of the download limiter. The worker can use at most 80 % of the store cap. The other 20 % stays for resolve requests.
4. The next day, titles with stored files get another Kinopoisk check. A Kinopoisk link frees their disk space.

Kinopoisk day budget:

- `KINOPOISK_DAILY_REQUESTS`, default 200 (the demo plan). `KINOPOISK_POSTER_SHARE`, default 50 %. The rest stays for Kinopoisk search and details.
- With batches of 250 and 89 % coverage, 100 requests find about 22,000 posters a day on the demo plan. The first 130,000 titles get their Kinopoisk check in about 6 days. Downloads are then needed mostly for the less popular titles.
- Before the first batch of the day, read `GET /v1.5/token`. It does not use the limit and returns `requestsRemaining` and `resetAt`. Then count each request.
- The response 403 with "Превышен дневной лимит!" marks the budget as used up until `resetAt`.
- Validate the query before you send it. A 400 response also uses one request of the day.
- A paid plan changes only `KINOPOISK_DAILY_REQUESTS`. More Kinopoisk links mean fewer downloads and less disk use. No code change is necessary.

#### Disk store

- `CATALOG_POSTER_DIR`, outside the release directory, for example `/var/lib/filecab/posters`. Path: `<dir>/<first 2 characters of catalogId>/<catalogId>.jpg`. The source format is kept in the content type.
- Table `CatalogPoster` (`catalogId`, `state` downloading or stored, `claimedUntil`, `byteSize`, `contentType`, `pinned`, `origin` worker or resolve, `createdAt`, `lastAccessedAt`). The sum of `byteSize` is the store size. `lastAccessedAt` updates at most once an hour.
- `pinned` is true when a library entry links the catalog item.
- Size cap `CATALOG_POSTER_MAX_BYTES`, default 10 GB. Before a new file goes over the cap, delete unpinned files in the order of last access, oldest first. Never delete a pinned file.
- An evicted file keeps the stored file path. The next display sends a resolve request.
- When the cap is full of pinned files, the resolve returns `unavailable` and Sentry gets one warning each day.
- Write to a temporary file, then rename. Delete orphan files and rows at startup.
- Accept only `image/jpeg`, `image/png` and `image/webp`, at most 1 MB. TMDB file names must match `^[A-Za-z0-9]+\.(jpg|png)$`. The server never fetches another origin.
- Serve the file with `Cache-Control: public, max-age=2592000`. A request for an evicted file returns 404 with `Cache-Control: no-store`, and the client sends a resolve request.
- The extension and website CSP `img-src` must allow the API origin, `image.tmdb.org`, the Kinopoisk image hosts and the Smotret image hosts.

### Local search

- No separate search table. `CatalogItem` gets the search columns `year`, `format`, `genreKeys` and `searchText`, next to `category` and `popularity`. The function that writes the snapshot also writes them, in the same statement.
- `searchText` holds the normalized Russian, English, original and romaji titles and the other names. Normalize with lowercase, `unaccent` and `ё` to `е`. The API computes it.
- A `pg_trgm` GIN index on `searchText` and a B-tree index on `category`, `popularity` and `id`.
- Match: trigram similarity and word prefix. Order: match rank, then popularity, then `catalogId`. The order is deterministic.
- Filters: category, year range, format and genre keys. Local data makes genre filtering possible, after the [genre mappings](../catalog-spec.md#genres) are verified.
- Pagination: offset and limit. `total` is exact. `hasMore` comes from a lookahead row.
- The results return internal catalog IDs and snapshots, as the provider search does.
- A local search needs no search cache. Keep `CatalogSearchCache` for the [search fallback](#assumptions) only.
- Anime search uses the imported Smotret series. Films and TV use the imported TMDB titles and the existing Kinopoisk items.

### Smotret import

| Phase    | Source                                                                   | Cursor         |
| -------- | ------------------------------------------------------------------------ | -------------- |
| `list`   | `GET /api/series?afterId=<cursor>&order=id&limit=1000&fields=…`          | Last series ID |
| `detail` | `GET /api/series/{id}` for each series without a description or episodes | Last series ID |

- The detail phase writes through the shared identity service and the genre resolver.
- The existing detail refresh job continues the partial updates.

About 40 list requests and one detail for each series at 1 each second: about 8–10 hours for 30,000 series.

### English anime descriptions

Smotret gives Russian descriptions only. Most Smotret series have a MyAnimeList ID, so the plan finds the English text through that ID.

| Order | Source                                             | Lookup                                                                                                                                                | License and status                                                                         |
| ----- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 1     | English Wikipedia, through Wikidata                | Wikidata SPARQL `wdt:P4086` (MAL anime ID) for 200 IDs in each query, then the `en.wikipedia.org` article. Read the lead with the REST summary route. | CC BY-SA 4.0. Store the article URL and show "Description: Wikipedia, CC BY-SA". Verified. |
| 2     | AniList GraphQL                                    | `Page(perPage: 50) { media(idMal_in: […], type: ANIME) { idMal description } }`                                                                       | Rejected. The terms forbid list and tracker services, mass collection and data storage.    |
| 3     | Machine translation of the Russian text (optional) | An LLM or a translation API translates the Smotret description.                                                                                       | The text stays Smotret content. Mark it as a machine translation. Off by default.          |

- Shikimori does not fit. The research read the Shikimori API docs and the GraphQL schema on 2026-12-23. Anime records have only `description`, `descriptionHtml` and `descriptionSource`, and the text is Russian. `english` is a title, not a description. The terms give no license for the descriptions, and many are copied from other sites. Shikimori can still give a missing English title through `english` (GraphQL `animes(ids: "…", limit: 50)`, 5 requests each second and 90 each minute, with the application name in `User-Agent`). This is optional.
- Do not use MyAnimeList or Jikan text. The MAL API agreement permits internal business use only and forbids changes to MAL content without written permission. Jikan returns MAL content.
- The description map gets the provenance of each language: source and URL. The Wikipedia license is a constant, CC BY-SA 4.0. The current snapshot keeps `ru` from Smotret and `en` from the enrichment.
- A Smotret refresh replaces only `ru`. An enrichment refresh replaces only `en`. See [Localization](../catalog-spec.md#localization).
- Wikipedia leads are often about the whole franchise, not about one season. Use a Wikipedia article only when its Wikidata item has the MAL ID of this series. Never match by title.
- Pace: Wikidata SPARQL 1 query each 2 seconds, Wikipedia 5 requests each second, with a descriptive `User-Agent`.
- The same Wikidata route can fill a missing Russian description from `ru.wikipedia.org`.

## Steps

The [implementation plan](catalog-import-implementation.md) gives the waves, the agents, the models and the token rules. The steps below list the content of each part.

### 1. Specs

- New `specs/integration-tmdb-spec.md`: configuration, operations, references, genres, the anime rule, the partial import, the updates, the 6-month rule and attribution.
- New `specs/catalog-posters.md`: the poster order, the Kinopoisk budget, the disk store, the cap and the eviction.
- `catalog-spec.md`: TMDB in the provider list, the routing table, the local search contract, the search fallback, "never delete catalog items", description provenance.
- `integration-smotret-anime-spec.md`: the import job, its pace and its switch, the English description enrichment. Keep the terms note.
- `integration-kinopoisk-spec.md`: Kinopoisk is no longer the default. The poster lookup and the daily budget.
- `domain-contract.md`: `posterUrlRu` in the snapshot, the merge rule of both poster fields, description provenance. `functionality.md` MODEL-03 and UX-01: two poster links and the fallback to the other link. `local-storage.md`: entry schema version 5. `library-api.md`: backup and public library pages with both links. `backend.md` and `development.md`: the new environment variables. `library-ui.md`: the TMDB and Wikipedia attribution. `roadmap.md`: the open gaps. `index.md`: the new specs.

### 2. Schema and contracts

- Prisma migration: `CatalogImportJob`, `CatalogImportEntry`, `CatalogPoster`, `CatalogItem.fetchedAt`, `CatalogItem.popularity`, `CatalogItem.upstreamMissing`, the search columns `CatalogItem.year`, `format`, `genreKeys` and `searchText`, the `pg_trgm` and `unaccent` extensions and the indexes. Backfill the search columns of existing items.
- `packages/contracts`: `posterUrlRu: string | null` in the snapshot and in the snapshot merge rules (`domain/rules.ts`), the `tmdb` provider value, the import job models, the resolve response, the description provenance and the local search response. No runtime parsers.
- `packages/local-library`: entry schema version 4 to 5 with `posterUrlRu`, the migration (copy `posterUrl` into `posterUrlRu` for non-TMDB posters, else null), the backup schema. `apps/api/src/library/backup.dto.ts` and `public-library-list.ts`: both links.

### 3. TMDB adapter

- `apps/api/src/catalog/tmdb.adapter.ts`, `tmdb.dto.ts` (class-validator), the genre crosswalk, the anime rule, `environment.ts`, the provider registry and routing.
- Tests: normalization fixtures for a film, a series, missing translations, a missing poster, an IMDb reference, an anime record and the merge with an existing Kinopoisk item that has a poster.

### 4. Posters

- `apps/api/src/catalog-poster/`: the static file route `GET /posters/{catalogId}.jpg` outside the API prefix, `POST /api/v1/catalog/posters/{catalogId}/resolve`, the deduplication in the process and across instances, the shared download limiter, the poster worker with the Kinopoisk batch lookup and the day budget, the disk store, the cap, the eviction and the startup cleanup.
- Extension and website CSP: `img-src`.
- Tests: 1,000 parallel resolve requests for one title give one download, also across two instances; an expired claim is taken again; requests above the limiter get `202` after the wait; the IP and account rate limit; the worker takes library titles and then popular titles; a Kinopoisk batch with a foreign ID is not used; the budget from `/v1.5/token` and the 403 limit response; out of budget the worker downloads; the worker stops at 80 % of the cap; the stop on TMDB 429; eviction keeps pinned files and does not change `posterUrlRu`; a failed stored file path sends one resolve request; a rejected file name and content type; a Kinopoisk URL found later deletes the file.

### 5. Local search

- `apps/api/src/catalog-search/`: the query, the filters, the pagination and the fallback. Connect it to `GET /api/v1/catalog/search`.
- Tests: integration tests for Russian and English titles, `ё`, typos, other names, the category filter, deterministic order, `hasMore`, `total` and the fallback on an empty result.

### 6. Import and update jobs

- `apps/api/src/catalog-import/`: the job runner, the TMDB discover and detail phases, the Smotret list and detail phases, the admin controller and the scheduler. Extend `catalog-refresh` with the TMDB changes, new titles and the age rule.
- Tests: continuation after a restart, a pause on 429, a failure of one record, the first scan limit, the daily growth after it, new releases outside the growth count, the 14-day changes limit, the age selection, `upstreamMissing` keeps the item, the Smotret `afterId` cursor.

### 7. English anime descriptions

- `apps/api/src/catalog-enrichment/`: the Wikidata SPARQL client, the Wikipedia summary client, the provenance, the job.
- Tests: a MAL ID with an article, a MAL ID without an article, a franchise article on another Wikidata item is not used, a Smotret refresh keeps `en`.

### 8. UI

- `packages/library`: the poster mode probe, `usePosterSource(snapshot)` for the library card, the popup card and the entry editor, the fallback to the other link, one resolve request for each visible card and the update of the item in the result list and the library view. Unit tests for the link selection and the fallback.
- `packages/library`, `apps/web`: the TMDB logo and notice in the website footer and in Settings. The description source line ("Wikipedia, CC BY-SA" with a link) on cards and in the entry editor. English and Russian strings.

### 9. Checks

- Run `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm check:boundaries`, `pnpm test:integration` and `pnpm test:e2e`. Report only failures and counts.

### 10. Review

- Run `/code-review high` and `/security-review` on the complete diff. Fix the confirmed findings.

### 11. Live run

- The owner gets a TMDB read access token, selects the Kinopoisk plan, checks the free disk space and creates `CATALOG_POSTER_DIR`.
- Run the TMDB import. Then the Smotret import with `SMOTRET_IMPORT_ENABLED=true`. Then the English description job.
- Check the counts, the Sentry warnings, the database size, the poster store size and the Kinopoisk budget use. Then update the [roadmap](../roadmap.md#known-gaps).
