# TMDB integration

## Purpose

Film and TV metadata, the partial catalog import and the partial updates through TMDB.
All [Catalog rules](catalog-spec.md) apply. This file defines the adapter differences.
[Catalog posters](catalog-posters.md) owns the poster links and the poster store.
Anime is not in scope. Anime comes only from [Smotret Anime](integration-smotret-anime-spec.md).

## Requirements

### Configuration and scope

- Provider key and reference source `tmdb`.
- TMDB is the default provider for films and TV. See [Routing](catalog-spec.md#routing).
- Authenticate with the read access token in the `Authorization: Bearer` header. Keep the token on the server.

| Variable                   | Value                                                            |
| -------------------------- | ---------------------------------------------------------------- |
| `TMDB_ENABLED`             | Default `false`. A disabled adapter needs no token.              |
| `TMDB_ACCESS_TOKEN`        | The read access token. Required when the adapter is enabled.     |
| `TMDB_API_ORIGIN`          | Default `https://api.themoviedb.org`                             |
| `TMDB_IMAGE_ORIGIN`        | Default `https://image.tmdb.org`                                 |
| `TMDB_REQUESTS_PER_SECOND` | Default 20                                                       |
| `TMDB_IMPORT_MAX_MOVIES`   | Default 100,000. Assumption: the owner did not set this number.  |
| `TMDB_IMPORT_MAX_TV`       | Default 30,000. Assumption: the owner did not set this number.   |
| `TMDB_IMPORT_DAILY_TITLES` | Default 5,000, permitted 1,000–10,000. Assumption, as the above. |

- Never fetch an origin that a user supplies.
- Do not send a token in a URL.

### Operations

| Operation        | Route                                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------------------- |
| Film discovery   | `GET /3/discover/movie`                                                                                     |
| TV discovery     | `GET /3/discover/tv`                                                                                        |
| Film details     | `GET /3/movie/{id}?language=en-US&append_to_response=translations,external_ids,keywords,alternative_titles` |
| TV details       | `GET /3/tv/{id}?language=en-US&append_to_response=translations,external_ids,keywords,alternative_titles`    |
| Text search      | `GET /3/search/movie` and `GET /3/search/tv`. Only the [search fallback](catalog-spec.md#search-fallback).  |
| IMDb lookup      | `GET /3/find/{imdb_id}?external_source=imdb_id`. See [IMDb lookup](#imdb-lookup).                           |
| Changes          | `GET /3/movie/changes` and `GET /3/tv/changes`                                                              |
| Genre dictionary | `GET /3/genre/movie/list` and `GET /3/genre/tv/list`                                                        |

- One detail request gives all the data of one record.
- The detail response is the record. A discover or search row only selects IDs and gives the popularity and the vote count.

### Identity and references

| Source field           | Reference                                |
| ---------------------- | ---------------------------------------- |
| Film ID                | `{ source: "tmdb", id: "movie/{id}" }`   |
| TV ID                  | `{ source: "tmdb", id: "tv/{id}" }`      |
| `external_ids.imdb_id` | `{ source: "imdb", id }`. Keep the `tt`. |

- The ID keeps the kind. TMDB uses the same numbers for films and TV. See [Provider references](domain-contract.md#provider-references).
- An empty or null `imdb_id` gives no reference.
- Check the returned ID on every detail response. Reject a mismatch before persistence.
- Catalog URLs are `https://www.themoviedb.org/movie/{id}` and `https://www.themoviedb.org/tv/{id}`.

### IMDb lookup

The adapter resolves an `imdb` reference in these steps:

1. Check that the ID matches `^tt\d{7,10}$`. Reject another ID before the request.
2. Send the IMDb lookup request. Count the film and TV records in the response.
3. Continue only with exactly one record. No record gives a missing record error. More than one record gives a conflict.
4. Read the detail of the record. Reject the detail when its `external_ids.imdb_id` is not the requested ID.
5. Store the record through the identity service.

### Category and format

| TMDB kind | Category | Format                                                        |
| --------- | -------- | ------------------------------------------------------------- |
| `movie`   | Films    | `cartoon` with genre 16 (Animation), else `movie`             |
| `tv`      | TV       | `animated-series` with genre 16 (Animation), else `tv-series` |

- Assumption: the format rule follows the Kinopoisk types. The design plan does not give it.
- A TV record is the complete series. It is not a season.

### Anime rule

- A record is anime when one of these conditions is true:
  - It has genre 16 (Animation) and `original_language` is `ja`.
  - It has the keyword 210024 (`anime`).
- A Kinopoisk [poster lookup](integration-kinopoisk-spec.md#poster-lookup) result of type `anime` marks the stored title as anime (`CatalogItem.isAnime`).
- An import or an update can find that a stored title is anime. It counts `skipped-anime` and also sets the mark.
- For a title with the mark:
  - Local search, the TMDB search and cached search pages leave it out.
  - The catalog item stays. Library entries that link it keep working, and its TMDB refresh continues. When TMDB itself lists the title as anime, a refresh does not change the snapshot. See [Roadmap](roadmap.md#known-gaps).
  - The poster worker does not look it up again.
- The adapter rejects an anime record with the reason `skipped-anime`. The import counts it and does not store a new item.
- Discover requests send `without_keywords=210024`. The detail check is still necessary, because the genre rule is not a discover filter.
- The search fallback removes anime records from its results.

### Titles and descriptions

The detail request uses `language=en-US`. Its `title` (film) or `name` (TV) and its
`overview` are the English base values. The `translations.translations` list gives the
values for each language in `data.title` (film), `data.name` (TV) and `data.overview`.

A translation value is absent when one of these conditions is true:

- The list has no entry for the language.
- The entry has no field for the value.
- The value is an empty string or contains only white space.

| Snapshot value    | Source                                                       | When the source value is absent                      |
| ----------------- | ------------------------------------------------------------ | ---------------------------------------------------- |
| `titles.en`       | The `en` entry with the region `US`, else another `en` entry | The `title` or `name` of the `en-US` detail response |
| `descriptions.en` | The same `en` entry                                          | The `overview` of the `en-US` detail response        |
| `titles.ru`       | The `ru` entry                                               | No Russian title                                     |
| `descriptions.ru` | The `ru` entry                                               | No Russian description                               |

- TMDB leaves the `en` title empty when it equals the original title. The fallback gives that title.
- When the `ru` title is empty and `original_language` is `ru`, use `original_title` (film) or `original_name` (TV) as the `ru` title.
- When the `en-US` value is also absent, the snapshot has no English value.
- Never put an English value into the `ru` key. The display fallback of [LANG-03](functionality.md#10-english-and-russian) shows another title.
- Assumption: keep `original_title` (film) or `original_name` (TV) under the `original_language` key when that key is not `en` or `ru`. The design plan does not give this rule.
- Values are trimmed. See [Titles and descriptions](domain-contract.md#titles-and-descriptions).

The `alternative_titles` part gives the [other names](catalog-spec.md#other-names) of the record:
`titles` for a film and `results` for a series.

- The part is optional. A record without it keeps the stored names.
- Ignore a name with more than 200 characters.
- Put the names of the regions `RU` and `US` first. Then apply the limit of 50 names.

### Media metadata

| Field      | Source                                                                                             |
| ---------- | -------------------------------------------------------------------------------------------------- |
| Year       | The year of `release_date` (film) or `first_air_date` (TV). An empty or invalid date gives null.   |
| Score      | `vote_average` and `vote_count` as an attributed TMDB score. A zero `vote_count` gives no score.   |
| Popularity | `popularity` on the catalog item. It is not a score. See [Popularity](catalog-spec.md#popularity). |
| Episodes   | TV `number_of_episodes` is the declared total. Films have no episodes.                             |
| Poster     | `poster_path`. See [Catalog posters](catalog-posters.md#poster-links).                             |

- A `poster_path` must match `^/[A-Za-z0-9]+\.(jpg|png)$`. Otherwise the record has no TMDB poster.
- The poster size is `w342`.
- A [feature spec](catalog-spec.md#feature-fields) can read other fields of the detail response and of the discover rows, for example `vote_count`, `status`, `belongs_to_collection` and `production_countries`. The feature spec owns their use.

### Genres

- The adapter sends the key `provider:tmdb:<genre ID>` for each genre. The resolver replaces it with an internal key.
- Film and TV genre IDs share one namespace. An ID that occurs in both lists has the same meaning.
- Keep a curated server-side crosswalk from the two genre lists. The lists are complete dictionaries, so the crosswalk can cover each ID. See [Genres](catalog-spec.md#genres).

### Partial import

The import selects titles through discover. It does not read the TMDB ID export.

1. For each year from the current year down to 1980, read the discover pages of that year.
2. Put each ID with its popularity and year into the import queue.
3. Read the details in popularity order, highest first, until the import limit of the kind.

| Kind | Discover query                                                                                             |
| ---- | ---------------------------------------------------------------------------------------------------------- |
| Film | `primary_release_year=<year>&sort_by=popularity.desc&include_adult=false&without_keywords=210024&page=<n>` |
| TV   | `first_air_date_year=<year>&sort_by=popularity.desc&include_adult=false&without_keywords=210024&page=<n>`  |

- Discover returns at most 500 pages of 20 results for each query. When a year has more than 500 pages, read each month of that year as a separate query. Films use `primary_release_date.gte` and `primary_release_date.lte`. TV uses `first_air_date.gte` and `first_air_date.lte`.
- The first scan reads only the discover pages that it needs to fill the import limits.
- The first scan stops at `TMDB_IMPORT_MAX_MOVIES` films and `TMDB_IMPORT_MAX_TV` series.
- After the first scan, the daily growth adds the next `TMDB_IMPORT_DAILY_TITLES` titles of the queue, most popular first. It takes three films for each series.
- When one kind has no more titles, the other kind does not take its part.
- The growth reads the next discover pages when the queue has titles for fewer than 7 days.
- The growth stops when the queue has no more titles from 1980 or later.
- Adult records are not in scope. Reject a detail with `adult: true`.
- The import is a [catalog import job](catalog-spec.md#import-jobs). It counts `matchedKinopoisk`, `created`, `skippedAnime`, `conflicts` and `failed`.
- A feature job can add titles outside these limits, for example before 1980. Its feature spec names the conditions. The anime rule, the adult rule, the identity match, the partial updates and the age rule apply to these titles too.

### Match with stored Kinopoisk items

Before the import writes a record, the identity service finds the stored item:

1. By the `tmdb` reference.
2. Else by the `imdb` reference.
3. Never by title or year.

| Field                         | Stored Kinopoisk item                               | New TMDB item        |
| ----------------------------- | --------------------------------------------------- | -------------------- |
| Russian title and description | Keep Kinopoisk. Fill only a missing value.          | TMDB                 |
| English title and description | Add from TMDB                                       | TMDB                 |
| Poster links                  | See [Poster links](catalog-posters.md#poster-links) | See the same section |
| Year, genres, episodes        | Keep. Fill only a missing value.                    | TMDB                 |
| References                    | Add `tmdb` and `imdb`                               | `tmdb` and `imdb`    |
| `popularity`                  | Add                                                 | TMDB                 |

- A match with another category or granularity is an identity conflict. Do not merge. Count it and report it to Sentry.
- The `tmdb` and `imdb` references of a record can belong to two catalog items. Then refresh the item with the `tmdb` reference. Leave the `imdb` reference with its owner and report it to Sentry.
- A record can match an item only by the `imdb` reference while that item has a different TMDB ID. This is an identity conflict. Do not import the record. Count it and report it to Sentry.

### Partial updates

The server does no full update. One TMDB daily update job runs these phases in this order.
The [job schedule](catalog-spec.md#job-schedule) starts it.

| Phase      | What it reads                                                                                                                                                                 |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Changes    | The changes routes since the last run, at most 14 days. Refresh only IDs that are in the catalog.                                                                             |
| New titles | Discover for the current year and the previous year. Add new IDs to the queue. A known ID that still waits in the queue becomes a new title too. They do not count as growth. |
| Age rule   | TMDB records whose `fetchedAt` is older than 150 days. See [Storage age](#storage-age).                                                                                       |
| Growth     | The next titles of the queue. See [Partial import](#partial-import).                                                                                                          |

- The age rule runs before the growth, so the 6-month limit has priority over new titles.
- For new titles, read 25 discover pages of the current year and 10 pages of the previous year for each kind. Read the details of these titles at the start of the growth phase.

- Each queue puts the TMDB titles that library entries link first.
- When the last changes run is more than 14 days ago, the age rule covers the missing period.
- A detail response with HTTP 404 keeps the catalog item and its snapshot. Mark the item `upstreamMissing` and stop its refresh. When the item has another TMDB reference that TMDB still returns, mark only the missing reference and continue with the other one. See [Never delete catalog items](catalog-spec.md#details-and-safe-enrichment).
- Each detail read and each discover row updates `popularity` and the [feature fields](catalog-spec.md#feature-fields) that come from TMDB.
- After each refreshed record, update the linked library entries. See [Details and safe enrichment](catalog-spec.md#details-and-safe-enrichment).

### Storage age

- The TMDB terms forbid a cache of TMDB content for more than 6 months (section 1.C).
- Each TMDB record keeps `fetchedAt`, the time of its last successful detail read.
- The age rule reads each record again before it is 150 days old. A batch contains all TMDB references of its items.
- An `upstreamMissing` record cannot get a new read. The operator status reports the number of these records and the age of the oldest one.
- Open decision: the owner keeps these records and does not delete them. This does not agree with the 6-month limit. See [Roadmap](roadmap.md#known-gaps).

### Rate limit and failures

- Send at most `TMDB_REQUESTS_PER_SECOND` requests each second for all API instances, through `ProviderRequestSlot`.
- Obey HTTP 429 and `Retry-After`. A 429 pauses the job. It also stops the TMDB requests of all API instances for the time in `Retry-After`, at most 1 hour. Without `Retry-After`, stop for 10 seconds.
- A text search counts only accepted records for the page and for `hasMore`. It counts two TMDB records of one catalog item as one result. One search reads at most 10 TMDB result pages, and the page size plus 40 details. At this limit, return the limitation `lookahead-exhausted`.
- A failure of one record fails only that record. Report it to Sentry as a warning, as the [Smotret detail refresh job](integration-smotret-anime-spec.md#detail-refresh-job) does.
- Keep these errors separate: missing or invalid token, throttling, missing record, malformed response and transport failure.

### Attribution

- Show the TMDB logo and the notice "This product uses the TMDB API but is not endorsed or certified by TMDB." See [Library UI](library-ui.md#attribution).
- Open decision: the TMDB terms forbid commercial use without a written agreement (section 2.A). Check this before a public release.

## Verification

Use deterministic fixtures. Fixtures do not prove live provider availability.

- A film and a series: titles, descriptions, year, format, score, episodes, references and the poster.
- The `en` title and description fallback:
  - No `en` translation entry: use the `en-US` detail values.
  - An `en` entry without `title`, `name` or `overview`: use the `en-US` detail values. Example: a series whose `en-US` entry has `name: ""` and no `overview`.
  - An `en` entry with an empty or blank value: use the `en-US` detail value. Example: a film whose `en-US` entry has `title: ""`.
- The `ru` values: no `ru` entry, a missing field and a blank value give no Russian value. They never give the English value.
- The other names of a film and of a series, the length limit and a record without them.
- A missing poster and a `poster_path` with an invalid file name give no TMDB poster.
- An IMDb reference, and an empty `imdb_id` without a reference.
- The IMDb lookup: one record, no record, two records, an invalid ID and a detail with another IMDb ID.
- The `tmdb` and `imdb` references on two items, and an IMDb match with an item that has a different TMDB ID.
- An anime record by genre and language, and by keyword: the adapter rejects it with `skipped-anime`.
- An adult record is rejected.
- The merge with a stored Kinopoisk item that has a poster.
- A detail ID mismatch, HTTP 404 and HTTP 429.
- The month split of a year with more than 500 discover pages.

## Provider documentation

- [API reference](https://developer.themoviedb.org/reference/intro/getting-started)
- [Discover movies](https://developer.themoviedb.org/reference/discover-movie)
- [Discover TV](https://developer.themoviedb.org/reference/discover-tv)
- [Rate limiting](https://developer.themoviedb.org/docs/rate-limiting)
- [Terms of use](https://www.themoviedb.org/api-terms-of-use)
