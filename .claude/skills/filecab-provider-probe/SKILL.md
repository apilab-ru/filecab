---
name: filecab-provider-probe
description: Safe live checks of Filecab catalog providers (TMDB, Kinopoisk Dev, Smotret Anime, Wikidata, Wikipedia, Shikimori) and capture of sanitized test fixtures. Use before you call a provider API from the shell or record fixtures.
---

# Provider probe

## Keys

- Read keys from `apps/api/.env` into a shell variable: `KP=$(grep '^KINOPOISK_API_KEY=' apps/api/.env | cut -d= -f2-)`. The TMDB token is `TMDB_ACCESS_TOKEN`.
- Never print, echo, log or write a key. Never put a key in a fixture, a file name or a report.
- Write probe scripts and raw responses to a new temporary directory, not in the repository. Delete it at the end.

## Budgets

| Provider      | Limit                                              | Rule                                                                                                       |
| ------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Kinopoisk Dev | 200 requests a day (demo), reset 00:00 Moscow time | Read `GET /v1.5/token` before and after; it is free. A 400 response also uses a request. `limit` is 1–250. |
| TMDB          | About 40 requests each second                      | Stay under 5 each second in probes. Bearer token in `Authorization`.                                       |
| Smotret Anime | Not stated; the terms forbid excessive load        | At most 1 request each second. Descriptive `User-Agent`. Documented routes only.                           |
| Wikidata      | SPARQL query service limits                        | At most 1 query each 2 seconds. Descriptive `User-Agent`.                                                  |
| Wikipedia     | REST API                                           | At most 5 requests each second. Descriptive `User-Agent`.                                                  |
| Shikimori     | 5 each second, 90 each minute                      | Application name in `User-Agent`.                                                                          |

Stay inside the request budget of the brief. Stop on HTTP 403 or 429.

## Known facts (2026-12-23)

- Kinopoisk `/v1.5/movie` accepts repeated `externalId.tmdb`. TMDB IDs there are bare numbers, so always send `type` and check each result type. Some Kinopoisk posters are on `image.tmdb.org`.
- TMDB `en` translations can have an empty title when it equals the original. Discover stops at 500 pages.

## Fixtures

- Save fixtures to `apps/api/src/catalog/fixtures/<provider>/<case>.json`, unless the brief names another directory.
- Keep only the fields that tests need, plus enough context to be realistic. Remove keys, tokens, account data and personal data.
- Name each fixture by its case, for example `tmdb/movie-detail-empty-en-title.json`.
