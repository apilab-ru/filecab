# Smotret Anime integration

## Purpose

Anime discovery and metadata through Smotret Anime (Anime 365).
All [Catalog rules](catalog-spec.md) apply. This file defines the adapter differences.

## Requirements

### Configuration and identity

- Provider and reference source `smotret`. The ID is the series ID.
- The origin is `SMOTRET_API_ORIGIN`. The default is `https://smotret-anime.online`.
- Configure origins, optional credentials, limits and timeouts on the server.
- A mirror shares identity only after you verify that it uses the same series IDs. Never switch mirrors to avoid restrictions.
- Use HTTPS. Disable credential access without a validated secure endpoint.
- Never fetch an origin that a user supplies.
- Follow HTTP redirects within the Fetch redirect limit and the request timeout.
- Send a descriptive `User-Agent` that identifies Filecab.

### Operations

The public catalog routes need no credentials:

| Route                  | Use                                               |
| ---------------------- | ------------------------------------------------- |
| `GET /api/series`      | Search, lookup and the [import](#import-job) list |
| `GET /api/series/{id}` | Series details                                    |

`GET /api/series` parameters that Filecab uses:

| Parameter | Rule                                                                                |
| --------- | ----------------------------------------------------------------------------------- |
| `limit`   | Default 50, maximum 1000                                                            |
| `offset`  | Search only. The documentation says that it is slow for large lists.                |
| `afterId` | Returns only the series with an ID greater than the value. The import list uses it. |
| `order`   | Only the value `id`: ascending series ID                                            |
| `fields`  | A comma-separated list of the fields to return                                      |

- The documentation does not give a default order for `/api/series`. Send `order=id` with `afterId`.

User data, playback and embed APIs need a token and are not in scope. Catalog operations
exclude playback, subtitles, translation media and provider accounts.

Filecab exposes the provider through:

- `GET /api/v1/catalog/search`, for an explicit provider search and the [search fallback](catalog-spec.md#search-fallback). A search without a provider reads the [local catalog](catalog-spec.md#local-search).
- `GET /api/v1/catalog/provider-items/smotret/{id}?locale=en|ru`
- `GET /api/v1/catalog/providers/{source}/{id}?locale=en|ru`

Persist each accepted record through the shared identity service before you return its
internal catalog ID.

### Search, filters and ordering

- Forward only the documented exact filters `myAnimeListId`, `type`, `year` and `season`. Never forward `chips` or other user keys.
- The only verified order is `order=id`, ascending. Do not offer year, title or score order. Other values return HTTP 200 but have no effect.
- The provider limit is 1000. A search requests at most 50 results.
- A search uses offset `(page - 1) × limit` and one bounded lookahead row, before normalization. The [import job](#import-job) uses `afterId` instead.
- Anime movies stay in the anime category.

### Search details

- Search reads the series details of each result that has no stored catalog identity. The catalog stores the identity when it has the `smotret/series` reference of the series.
- A stored identity has no age limit. Search does not read the details of a stored series again. The [detail refresh job](#detail-refresh-job) updates stored series.
- Search reads at most `CATALOG_PROVIDER_CONCURRENCY` details at the same time.
- Use the detail only when it has the same series ID. Otherwise, use the search row.
- A failed detail request does not fail the search. The result then contains only the search data.
- A search result of a stored series contains the stored metadata, enriched with the search data.

### Detail refresh job

A durable server job reads the details of stored Smotret series again. It finds missing
descriptions and changed episode counts.

| Setting     | Value                                                                                   |
| ----------- | --------------------------------------------------------------------------------------- |
| Interval    | `CATALOG_REFRESH_INTERVAL_SECONDS`, default 86400 (24 h), minimum 3600, maximum 2592000 |
| Active jobs | One queued or running job                                                               |
| Pace        | 300 ms after each provider request                                                      |
| Batch       | 25 series in each claim                                                                 |

- The job selects a stored series when one of these conditions is true:
  - The snapshot has no description from Smotret. A snapshot with only an `en` description from Wikipedia is such a snapshot.
  - The declared episode total is unknown.
  - The available episode count is unknown.
  - The available episode count is less than the declared total.
- The server starts a job when no job is active and the last job started before the interval.
- `POST /api/v1/catalog/admin/refresh` with `{ "provider": "smotret" }` starts a job at once. When a job is active, the route returns the active job. A queued job starts at once, also when it waits for the provider. The pause count stays. A running job continues.
- `GET /api/v1/catalog/admin/refresh?provider=smotret` returns the last job, or null.
- Only an account in `CATALOG_OPERATOR_ACCOUNT_IDS` can use these routes. See [Genres](catalog-spec.md#genres) for the development exception.
- The job continues after a server restart. A lock that expires lets another instance continue the job.
- A rate limit, an outage or a timeout pauses the job. Use the waits of the catalog data job. After 40 pauses, the job fails.
- A missing series, an invalid response or an identity conflict fails only that series. The job continues.
- Report each failed series to Sentry as a warning. The report contains the job ID, the provider, the series ID, the catalog ID and the reason: the error code, the HTTP status, the safe message and the validation issues.
- After each refreshed series, update the linked library entries. See [Details and safe enrichment](catalog-spec.md#details-and-safe-enrichment).

### Import job

A [catalog import job](catalog-spec.md#import-jobs) reads all Smotret series through the
documented API. It downloads no posters. After the import, the
[detail refresh job](#detail-refresh-job) continues the updates.

| Phase    | Request                                                                  | Cursor                         |
| -------- | ------------------------------------------------------------------------ | ------------------------------ |
| `list`   | `GET /api/series?afterId=<cursor>&order=id&limit=1000&fields=…`          | The largest received series ID |
| `detail` | `GET /api/series/{id}` for each series without a description or episodes | The last series ID             |

1. The list phase starts with the cursor 0.
2. After each page, store the largest series ID of the page as the cursor.
3. The list phase stops when a page is empty. Then the detail phase starts.
4. The detail phase reads the series in ascending ID order.

- The list phase requests only the fields that it stores, through `fields`.
- The detail phase writes through the shared identity service and the genre resolver.
- Send at most 1 request each second.
- On HTTP 403 or 429, stop the job and report it to Sentry. An operator starts the job again.
- The operator switch `SMOTRET_IMPORT_ENABLED` has the default `false`. When it is `false`, the import route rejects a Smotret import.
- A series keeps its Smotret poster URL. See [Poster links](catalog-posters.md#poster-links).
- Assumption: a 403 or 429 stops the job and does not pause it, because the terms forbid excessive load. The design plan does not say if the job continues after a wait.

### New series

The [job schedule](catalog-spec.md#job-schedule) starts a daily import job for new series only.

1. The list phase starts with the largest series ID of the last complete import.
2. The detail phase reads only the series of this list phase.

- The job uses the rules of the [import job](#import-job), also the pace and the stop on HTTP 403 or 429.
- After a stopped job, the scheduler starts no Smotret import until an operator import is complete.

### English descriptions

Smotret gives Russian descriptions only. An enrichment job adds English descriptions
through the MyAnimeList ID of the series.

| Order | Source                                  | Status                    |
| ----- | --------------------------------------- | ------------------------- |
| 1     | English Wikipedia, through Wikidata     | Required                  |
| 2     | Machine translation of the Russian text | Optional. Off by default. |

Wikipedia lookup:

1. Find the Wikidata items with `wdt:P4086` (MyAnimeList anime ID). Send at most 200 IDs in each SPARQL query.
2. Get the `en.wikipedia.org` article of each item.
3. Read the lead of the article with the REST summary route.

- Use an article only when its Wikidata item has the MyAnimeList ID of this series. Never match by title. A franchise article on another Wikidata item is not a match.
- Store the article URL as the source of the `en` description. The license is always CC BY-SA 4.0, so the snapshot does not keep it. See [Description sources](domain-contract.md#description-sources).
- A changed text keeps the same license.
- A machine translation is Smotret content. Mark its source as a machine translation.
- An enrichment refresh replaces only `en`. A Smotret refresh replaces only `ru`.
- An operator starts the job with `POST /api/v1/catalog/admin/enrichment`. The response is `202` with the job. When a job is active, the route returns that job. `GET /api/v1/catalog/admin/enrichment` returns the state and the counts of the last job. Only `CATALOG_OPERATOR_ACCOUNT_IDS` can use these routes. The job has no schedule. Assumption: the design plan does not name a start route.
- Optional: the same Wikidata lookup can fill a missing Russian description from `ru.wikipedia.org`.
- Pace: 1 Wikidata SPARQL query each 2 seconds. At most 5 Wikipedia requests each second. Send a descriptive `User-Agent`.
- Do not use AniList. Its API terms forbid list and tracker services, mass collection and data storage.
- Do not use Shikimori, MyAnimeList or Jikan text. Shikimori descriptions are Russian and have no license. The MyAnimeList API agreement forbids this use, and Jikan returns MyAnimeList content.
- Optional: Shikimori can give a missing English title through its `english` field.

### External references

| Source field    | Reference                                              |
| --------------- | ------------------------------------------------------ |
| Series ID       | `{ source: "smotret", id }`                            |
| `myAnimeListId` | `{ source: "myanimelist", id }`. Never Shikimori.      |
| `aniDbId`       | No reference                                           |
| Shikimori ID    | `{ source: "shikimori", id }`, only from a series link |

- Never pass Shikimori IDs as MAL IDs because the numbers are equal.
- `myAnimeListId: 0` means no MAL match. Do not create a MAL reference or a MAL score for it.
- Accept every `aniDbId` value, also `0`. Do not create an AniDB reference.
- Reject negative and noninteger MAL IDs. Keep the series ID and the other results usable.
- MAL IDs and IDs from Shikimori links identify the catalog item, as the series ID does. A reference that another catalog item has is an identity conflict for this series.
- List synchronization compares the Shikimori ID from these links. See [Identity resolution](user-list-sync-spec.md#identity-resolution).
- An unsupported lookup returns a capability or unresolved state.

### Titles and descriptions

- Keep one title for each language code: `ru`, `en`, `ja` and `ja-Latn` for romaji. `titles.en` is not necessarily the original title.
- Ignore the `short`, `short-ja` and `other` titles. They are not languages.
- Keep the first description of each language in a documented fixed source order. Descriptions have no language tag: Cyrillic text is `ru`, Latin text is `en`.
- A Latin Smotret description does not replace an `en` description from the [English descriptions](#english-descriptions) job. Assumption: the design plan does not give this case.
- An empty map means missing metadata.

### Media and episodes

- Normalize poster, catalog URL, year, format, genres, declared total, available episodes and attributed scores.
- Do not combine MAL and World Art scores into an unlabeled popularity value.
- A poster URL with no path other than `/` is missing. Use a valid small poster instead. If neither exists, return null.
- `numberOfEpisodes` is the declared total.
- The available count includes only listed narrative episode types. The episode array is not a complete total unless verified.
- Missing or truncated arrays never invent or erase totals.
- Dubs and translations are not separate episodes.
- `descriptions`, `genres` and `episodes` are not in the OpenAPI schema. Accept them only as optional validated fields. Request `genres` in search. Use `descriptions` and `episodes` only in detail.

### Genres

- Map genres through `GenreMapping` by the Smotret genre ID.
- The adapter sends the key `provider:smotret:<genre ID>` for each genre. The resolver replaces it with an internal key.
- Ignore IDs 46 (award winners) and 50 (adult cast). They do not describe a genre.
- Convert subgenre IDs before the lookup: 54 to 17 (martial arts), 74 to 22 (romance), 77 to 30 (sports) and 79 to 11 (games).
- Genre capability and genre filtering stay disabled.
- Never treat unrelated genres as equal. Document any semantic remapping and keep the original reference.
- Without a dictionary endpoint, use complete bounded pagination or a managed mapping. Never describe a sample as complete.
- Smotret Anime has no genre dictionary route. An operator verifies a mapping after the meaning review. See the [verification rule](catalog-spec.md#genres).
- Delete the mappings of ignored and converted IDs. The resolver never reads them.
- IDs 12, 26 and 28 do not occur in public series. An operator can verify them after the meaning review.

### Persistence and pagination

- Normalize before you build the continuation.
- Remove duplicates by verified identity, not by title.
- A valid series ID is usable without cross-provider references.
- Get `hasMore` from eligible continuation, not from grouped observables or ID bucket counts.
- Empty lists complete normally.

### Failures

Keep these errors separate: missing series, malformed response, unsupported filter,
denial, throttling and transport failure. Never clear libraries. Catalog, cache and genre
failures cannot block manual saves. Do not send notes, status, personal ratings or
progress upstream.

The site terms prohibit unauthorized bulk collection and automation that bypasses the
API or its limits. Use documented routes only. Apply Filecab timeout, payload, retry,
concurrency and page-size limits.

The terms also forbid "unauthorized mass data collection" and "excessive load" (section 3).
The [import job](#import-job) is mass collection. The owner accepts this risk. The job uses
documented routes only, a descriptive `User-Agent`, 1 request each second, a stop on HTTP 403
or 429 and the switch `SMOTRET_IMPORT_ENABLED`.

## Verification

Verify the mirror schema, lookup, pagination, credentials and usage conditions before
activation. Test namespace separation, offset arithmetic, empty titles, descriptions and
episodes, incomplete totals, genre mapping, records without cross-provider IDs,
persistence completion and continuation.

Import job: the list request sends `afterId`, `order=id` and `limit=1000`. The cursor is the
largest received ID. An empty page ends the list phase. A restart continues from the cursor.
HTTP 403 and 429 stop the job. The switch `false` rejects the import.

English descriptions: a MyAnimeList ID with an article, a MyAnimeList ID without an article,
a franchise article on another Wikidata item is not used, and a Smotret refresh keeps `en`.

## Provider documentation

- [API documentation](https://smotret-anime.org/api-docs)
- [OpenAPI description](https://smotret-anime.org/api/openapi.yaml)
- [Usage conditions](https://smotret-anime.org/docs/terms)
- [Wikidata SPARQL service](https://query.wikidata.org/)
- [Wikipedia REST summary](https://en.wikipedia.org/api/rest_v1/)
