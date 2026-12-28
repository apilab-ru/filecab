# Kinopoisk Dev integration

## Purpose

Film and TV search, reference resolution and metadata through Kinopoisk Dev.
All [Catalog rules](catalog-spec.md) apply. This file defines the adapter differences.
Streaming, provider accounts and watchlist synchronization are not in scope. To add personal
Kinopoisk data, use the [library import from CSV](library-import.md).

## Requirements

### Configuration and scope

- Provider key `kinopoisk`. References use the sources `kinopoisk`, `imdb` and `tmdb`. A TMDB ID is `movie/{id}` for a film and `tv/{id}` for a series.
- The default origin is `https://api.poiskkino.dev`. The old origin `https://api.kinopoisk.dev` redirects there with HTTP 301.
- A replacement origin must keep existing identity mappings. Do not use `kinopoiskapiunofficial.tech`.
- Follow at most 5 HTTP redirects within the request timeout. Send the API key only to the configured origin and, with HTTPS, to `api.poiskkino.dev` and `api.kinopoisk.dev`. A redirect to another address is a transport failure.
- Authenticate with the `X-API-KEY` header. Keep the key on the server.
- The adapter is opt-in: `KINOPOISK_ENABLED` and `KINOPOISK_API_KEY`.
- Kinopoisk Dev is an optional provider. It is not the default provider of a category. [TMDB](integration-tmdb-spec.md) is the default for films and TV. See [Routing](catalog-spec.md#routing).
- Stored Kinopoisk items stay. A TMDB import that matches them keeps their Kinopoisk poster and Russian data. See [Match with stored Kinopoisk items](integration-tmdb-spec.md#match-with-stored-kinopoisk-items).
- Google login needs no Kinopoisk account.
- The demo plan permits development and home use only: 200 requests a day and pages up to 10. Production use needs a suitable plan.

### Simplified scope

These exceptions override the shared catalog rules for this adapter:

- Each upstream request has a fixed 30-second timeout and a fixed payload limit. Configurable budgets and Retry-After handling are not in scope. The [day budget](#poster-lookup) is the only exception.
- Additional TMDB verification, filter-value validation and nested provider DTO validation are not in scope.

### Operations

| Operation         | Route                                                      | Notes                                                       |
| ----------------- | ---------------------------------------------------------- | ----------------------------------------------------------- |
| Text search       | `GET /v1.4/movie/search`                                   | `query`, `page`, `limit`. Rejects all filters and orders.   |
| Discovery         | `GET /v1.4/movie`                                          | Page and limit, repeated `type`, `selectFields`, filters    |
| Ordered discovery | v1.5 cursor endpoint                                       | Opaque `next` cursor and `hasNext`                          |
| Details           | `GET /v1.4/movie/{id}`                                     | Documents 401, 403 and 404                                  |
| Genre dictionary  | `GET /v1/movie/possible-values-by-field?field=genres.name` | Names only                                                  |
| Poster lookup     | `GET /v1.5/movie` with repeated `externalId.tmdb`          | Only the poster worker. See [Poster lookup](#poster-lookup) |
| Budget status     | `GET /v1.5/token`                                          | Does not use the day limit                                  |

Text search and discovery are separate capabilities. Use only the filters of each
operation. Enforce the category on every result. Never label mixed results as filtered.
Do not send a locale parameter upstream.

### Film and TV classification

| Category | Provider types                               |
| -------- | -------------------------------------------- |
| Films    | `movie`, `cartoon`                           |
| TV       | `tv-series`, `animated-series`               |
| Anime    | Not supported. Never treat `anime` as films. |

Keep category and format separate. Report unknown types. Check that `isSeries` agrees
with the type. Exclude anime and unknown types.

### Details and external references

- Resolve Kinopoisk title IDs and the exact IMDb and TMDB fields.
- Keep the IMDb `tt` prefix and leading zeros.
- TMDB references have a `movie` or `tv` scope. An ambiguous scope stays unresolved.
- Kinopoisk HD IDs and playback URLs are not title IDs or internal keys.
- An empty or invalid reference must not become an unrestricted search.
- Check the returned title ID on every detail request. Check an external reference again after its detail read. Reject a mismatch before persistence.

### Metadata normalization

- Normalize Russian and international names, aliases, description, poster, year, format, genres, ratings, catalog URL and references.
- Catalog URLs use `/film/{id}/` for films and `/series/{id}/` for TV.
- Map only verified EN and RU name tags to `en` and `ru`. Other tags can be countries. They become `und`.
- Do not assume that `alternativeName` is original or English.
- A missing poster stays null. Do not use a placeholder.
- Scores must be positive finite values up to 10. Zero means no score.
- IMDb and TMDB scores need a valid matching identifier before you make a link.
- Keep personal ratings, provider scores and popularity separate.
- Watch-provider and HD links are optional metadata. They never replace saved sources.

### Year

- A present year must be a positive integer. Missing and null years are permitted.
- Year 0 means unknown. Store null.
- Reject negative and noninteger years. Do not coerce text.
- An invalid year in one result must not reject the complete search.

### Episode totals

The adapter reports unknown episode counts. Missing, partial or duplicate season data
never gives a total. A provider series is not automatically an anime season from another catalog.

### Genres

- Genre names are case-normalized provider identities. Remove duplicates in each snapshot.
- Map genres through `GenreMapping` with the namespace `kinopoisk` and the lowercase name as the external ID.
- Ignore `церемония`. It is a broadcast format, not a genre.
- Map `игра` to the internal `game-show` genre. It names TV game shows. It is not the anime `game` theme.
- Delete numeric Kinopoisk mappings. Catalog records never contain numeric genre IDs.
- The adapter sends the key `provider:kinopoisk:<lowercase name>` for each genre. The resolver replaces it with an internal key.
- Dictionary slugs and detail slugs are different. Do not use them as a crosswalk.
- Genre filtering stays unavailable until internal mappings are verified.
- Translated labels do not create new genre identities.

### Filters and ordering

| Capability        | Value                                                |
| ----------------- | ---------------------------------------------------- |
| Discovery filters | `year`, `format`, `providerRating` (Kinopoisk score) |
| Discovery orders  | `year-asc`, `year-desc`, `rating-desc`               |
| Text search       | No filters, no orders                                |

- Do not offer `rating-asc`. Continuation through missing scores times out upstream. Reject it before fetching. Do not drop unrated records or change the order.
- Send only the selected sort field and direction. Keep the provider order for equal values.
- Do not add an ID sort. Compound sorts can exceed the upstream timeout.
- Never sort one returned page locally.
- Reject filters and orders that are not advertised.
- Provider rating filters never use personal ratings.

### Pagination

Unordered discovery and text search use bounded replay from upstream page 1 for each display page:

1. Read fixed 50-record upstream pages.
2. Classify the records and remove duplicate series by title ID.
3. Slice the requested display page.
4. Read at most 20 upstream pages. Stop when one more eligible result proves `hasMore`.

No continuation state is shared between requests. When the limit prevents a decision,
return `lookahead-exhausted` and omit the total. A short filtered page alone does not
prove the end. Totals describe eligible Filecab results.

Ordered discovery uses the v1.5 cursor endpoint:

- Request the display page size plus one lookahead record, at most 50 records.
- Keep this upstream size constant across display pages.
- Follow the `next` cursor and `hasNext`. Do not request a total or use offset pages.
- Reject a missing or repeated continuation cursor.

### Localization

Use the requested `en` or `ru` for available fields with the shared fallbacks. Do not
invent a language parameter or English descriptions. A name without a known language uses the
script of its text: Cyrillic is `ru`, Latin is `en`. Keep known titles, references and user
fields when incoming metadata is missing.

### Poster lookup

The [poster worker](catalog-posters.md#poster-worker) finds Kinopoisk posters for TMDB titles
in batches. This section defines the request and the day budget.

| Kind  | Request                                                                                                                                                                                                           |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Films | `GET /v1.5/movie?limit=250&type=movie&type=cartoon&type=anime&externalId.tmdb=<id>…&selectFields=id&selectFields=externalId&selectFields=poster&selectFields=type&selectFields=isSeries&notNullFields=poster.url` |
| TV    | The same request with `type=tv-series&type=animated-series&type=anime`                                                                                                                                            |

- Send at most 250 TMDB IDs in one request. `limit` is 1–250.
- Send the bare TMDB number in `externalId.tmdb`, without the kind. Films and TV go in separate batches.
- Use a result only when all these conditions are true:
  - Its `externalId.tmdb` is in the batch.
  - Its type matches the category of the batch.
  - Its poster host is a Kinopoisk image host. See [Poster links](catalog-posters.md#poster-links).
- A result of type `anime` gives no poster. It marks the TMDB title as anime when these conditions are true. See [Anime rule](integration-tmdb-spec.md#anime-rule).
  - Its `isSeries` agrees with the category of the batch. A film and a series can have the same TMDB number.
  - No other result with that TMDB ID has a type of the category. The request returns only records with a poster, so a record without one is not in this check.
- Validate the query before you send it. A 400 response also uses one request of the day.
- A feature spec can add `selectFields` values to these requests. More fields add no requests. `selectFields=votes` gives `votes.kp`, the Kinopoisk vote count.

Day budget:

| Setting                    | Value                                                                                                             |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `KINOPOISK_DAILY_REQUESTS` | Default 200, the demo plan. A paid plan changes only this value.                                                  |
| Reset                      | `resetAt` from `GET /v1.5/token`, 21:00 UTC (00:00 Moscow time)                                                   |
| Poster share               | `KINOPOISK_POSTER_SHARE`. See [Poster worker](catalog-posters.md#poster-worker). The poster worker uses it first. |
| Vote pass share            | 10% of the poster share. The poster worker uses the other 90%. See [Vote counts](quick-marking.md#vote-counts).   |

- Before the first poster batch of the day, read `GET /v1.5/token`. It returns `requestsLimit`, `requestsRemaining` and `resetAt`. Then count each request.
- Search and detail requests count against the same day budget.
- The response 403 with "Превышен дневной лимит!" marks the budget as used up until `resetAt`.
- Never go around the tariff limits.

### Failures and quotas

Keep these errors separate: missing or invalid credentials, insufficient access, quota,
provider failure, missing title and malformed response. Obey throttling. Never switch keys
to avoid limits. Keep secrets out of URLs, visible headers, logs and Swagger examples.

## Verification

Verify the API version before activation. Check text search, discovery, details and the
genre dictionary separately. Test TV and category enforcement, filter combinations, IMDb
strings, TMDB scope, incomplete episodes, null posters, genre mapping, filtered
pagination, authentication failures, a redirect to another host and locale fallback. Test the poster lookup: a result with
a foreign TMDB ID, a wrong type or a TMDB poster host is not used; an anime result marks only a title
of its own kind; the budget comes from
`/v1.5/token`; the 403 day-limit response stops the lookups until `resetAt`.

## Provider documentation

- [Current API documentation](https://api.poiskkino.dev/documentation)
- [Text search](https://kinopoiskdev.readme.io/reference/moviecontroller_searchmoviev1_4)
- [Filtered discovery](https://kinopoiskdev.readme.io/reference/moviecontroller_findmanybyqueryv1_4)
- [Details](https://kinopoiskdev.readme.io/reference/moviecontroller_findonev1_4)
- [Pricing and usage](https://poiskkino.dev/)
