# Admin panel

## Purpose

The admin panel lets a catalog operator control the catalog jobs from the website. It shows the
state and the history of the jobs, the poster store and the genre review. It runs the operator
actions that are now available only through Swagger.

This file owns the panel, the operator routes that the panel adds and the job statistics. The
job behavior stays in [Catalog](catalog-spec.md#import-jobs), [Catalog posters](catalog-posters.md)
and the integration specs.

## Requirements

### Access

**ADM-01.** The panel is the website route `/admin`. The extension has no panel.

**ADM-02.** `GET /api/v1/auth/me` returns `operator: boolean`. The value is `true` when the
account ID is in `CATALOG_OPERATOR_ACCOUNT_IDS`. See [Session endpoints](auth.md#session-endpoints).

**ADM-03.** When `NODE_ENV` is `development`, `operator` is `true` for each signed-in account.
This agrees with the development rule of `CatalogOperatorGuard`.

**ADM-04.** For an operator account, the website sidebar shows Admin. For other accounts, the
sidebar does not show Admin.

**ADM-05.** The `operator` flag controls only the display. `CatalogOperatorGuard` stays the
access control for each operator route.

**ADM-06.** A visitor without a session who opens `/admin` sees the sign-in prompt. A signed-in
account that is not an operator sees "Operator access is required". The page does not call
operator routes for this account.

**ADM-07.** When an operator route returns `403`, the panel shows "Operator access is required".
When it returns `401`, the panel follows the normal session refresh of the website.

### Operator routes

All paths start with `/api/v1`. Each route uses `CatalogOperatorGuard`. "New" routes are part of
this spec.

| Route                                                                                                      | Status   | Panel section                       |
| ---------------------------------------------------------------------------------------------------------- | -------- | ----------------------------------- |
| `GET catalog/admin/import?provider=`                                                                       | Existing | [Imports](#imports)                 |
| `POST catalog/admin/import`                                                                                | Existing | [Imports](#imports)                 |
| `POST catalog/admin/import/stop`                                                                           | New      | [Imports](#imports)                 |
| `GET catalog/admin/import/queue?provider=tmdb`                                                             | New      | [Imports](#imports)                 |
| `GET catalog/admin/refresh?provider=`                                                                      | Existing | [Detail refresh](#detail-refresh)   |
| `POST catalog/admin/refresh`                                                                               | Existing | [Detail refresh](#detail-refresh)   |
| `POST catalog/admin/refresh/stop`                                                                          | New      | [Detail refresh](#detail-refresh)   |
| `POST catalog/admin/refresh/entries`                                                                       | Existing | [Library entries](#library-entries) |
| `GET catalog/admin/enrichment`                                                                             | Existing | [Descriptions](#descriptions)       |
| `POST catalog/admin/enrichment`                                                                            | Existing | [Descriptions](#descriptions)       |
| `POST catalog/admin/enrichment/stop`                                                                       | New      | [Descriptions](#descriptions)       |
| `GET catalog/admin/jobs`                                                                                   | New      | [Job history](#job-history)         |
| `GET catalog/admin/jobs/daily`                                                                             | New      | [Job history](#job-history)         |
| `GET catalog/admin/posters`                                                                                | New      | [Posters](#posters)                 |
| `POST catalog/admin/genres/refresh`                                                                        | Existing | [Genres](#genres)                   |
| `GET catalog/admin/genres/review?provider=&includeVerified=`                                               | Existing | [Genres](#genres)                   |
| `POST catalog/admin/genres/conflicts/{conflictId}/resolve`                                                 | New      | [Genres](#genres)                   |
| `POST catalog/admin/genres/mappings/{provider}/{externalId}`                                               | New      | [Genres](#genres)                   |
| `DELETE catalog/admin/cache?provider=`                                                                     | Existing | [Search cache](#search-cache)       |
| `GET catalog/admin/{feature}?job=`, `POST catalog/admin/{feature}` and `POST catalog/admin/{feature}/stop` | New      | [Feature jobs](#feature-jobs)       |

- The panel does not use `POST diagnostics/admin/error-report`. That route is for the Sentry check only.
- The panel does not show catalog match jobs or list sync jobs. They belong to each account.
- New routes return `schemaVersion: 1` and the [common error envelope](backend.md). Add a DTO and
  its Swagger documentation for each new route.
- New routes are read-only unless the table name starts with `POST` or `DELETE`.

### Panel layout

The panel has these sections: Overview, Imports, Detail refresh, Descriptions, one section for each
feature with [feature jobs](#feature-jobs), Posters, Genres, Library entries and Search cache.

- Overview shows one job card for each job type and provider: the TMDB import, the Smotret import,
  the Smotret detail refresh, the description job and each feature job. It also shows the poster store meter.
- Overview shows a warning for each failed latest job and for each active provider pause.

### Job card

A job card shows the latest job of one job type and one provider.

| Field          | Source                                         | Display                                                           |
| -------------- | ---------------------------------------------- | ----------------------------------------------------------------- |
| State          | `state`                                        | A badge: queued, waiting, running, succeeded, failed or cancelled |
| Kind and phase | `kind`, `phase` (import only)                  | Text, for example "Daily update · changes"                        |
| Counts         | `counts`                                       | One number for each outcome that is not zero                      |
| Entries        | `entries`                                      | "Library entries updated"                                         |
| Pauses         | `pauses`                                       | "Provider limit waits"                                            |
| Started        | `createdAt`                                    | Local date and time                                               |
| Duration       | `finishedAt − createdAt`, or now − `createdAt` | Hours and minutes                                                 |
| Resume         | `resumeAt`                                     | "Continues at …" when not null                                    |
| Next start     | `nextRunAt` (import only)                      | "Next scheduled start …" or "Not scheduled"                       |
| Error          | `error`                                        | Text, when not null                                               |

- A queued job with a `resumeAt` in the future shows the state "waiting".
- The status routes return `pauses`. Add `pauses` to `CatalogImportJob`, `CatalogRefreshJob` and
  `CatalogEnrichmentJob`.
- Import, refresh and description jobs keep no total, so a job card has no progress bar.
- While a job is queued or running, the panel reads its status route each 5 seconds.
- The panel stops the reads when the job finishes or when the browser tab is hidden. It reads the
  status again when the tab becomes visible.

### Actions

Each action button calls one operator route. While the request runs, the button is disabled.

| Action                              | Route                                 | Confirmation                                           |
| ----------------------------------- | ------------------------------------- | ------------------------------------------------------ |
| Start the TMDB import               | `POST catalog/admin/import` `tmdb`    | Yes. The first scan sends many provider requests.      |
| Start the Smotret import            | `POST catalog/admin/import` `smotret` | Yes. A full import reads all series.                   |
| Stop an import                      | `POST catalog/admin/import/stop`      | Yes                                                    |
| Start the detail refresh            | `POST catalog/admin/refresh`          | No                                                     |
| Stop the detail refresh             | `POST catalog/admin/refresh/stop`     | Yes                                                    |
| Start the description job           | `POST catalog/admin/enrichment`       | No                                                     |
| Stop the description job            | `POST catalog/admin/enrichment/stop`  | Yes                                                    |
| Start a feature job                 | `POST catalog/admin/{feature}`        | Yes for a one-time job. No for the other jobs.         |
| Stop a feature job                  | `POST catalog/admin/{feature}/stop`   | Yes                                                    |
| Refresh a provider genre list       | `POST catalog/admin/genres/refresh`   | No                                                     |
| Resolve a genre conflict or mapping | See [Genres](#genres)                 | No                                                     |
| Publish catalog data to entries     | `POST catalog/admin/refresh/entries`  | Yes                                                    |
| Clear the search cache              | `DELETE catalog/admin/cache`          | Yes. The dialog names the provider or "all providers". |

- A Start button is disabled while a job of the same type and provider is queued or running.
- A Stop button shows only while a job is queued or running.
- After an action, the panel shows the route result. For an error, it shows the error message and
  the correlation ID.
- `503` from a start route shows "This job is turned off on the server".

### Stop routes

`POST catalog/admin/import/stop` and `POST catalog/admin/refresh/stop` take `{ "provider": "…" }`.
`POST catalog/admin/enrichment/stop` takes no body.

- Add the state `cancelled` to `CatalogImportJobState`, `CatalogRefreshJobState` and
  `CatalogEnrichmentJobState`. This agrees with `CatalogMatchJobState`.
- The route sets the active job to `cancelled` and sets `finishedAt`. It keeps the counts.
- A running job stops after its current record. It does not start a new record after the state
  change.
- The route returns `200` with the status of the provider. When no job is active, the route
  changes nothing and returns `200` with the latest job.
- A cancelled TMDB first scan keeps its queue. The next start continues from the queue, as after a
  failed scan.
- A cancelled scheduled job does not stop the schedule. The next scheduled start runs as usual.
- The scheduler and the [job schedule](catalog-spec.md#job-schedule) rules treat `cancelled` as a
  finished job.

### Imports

The Imports section has one job card for TMDB and one for Smotret.

- It shows `upstreamMissing.count` and `upstreamMissing.oldestFetchedAt` of the import status.
- For TMDB, it shows the import queue from `GET catalog/admin/import/queue?provider=tmdb`.

The queue route returns the counts of `CatalogImportEntry` rows:

```json
{
  "schemaVersion": 1,
  "provider": "tmdb",
  "categories": [
    {
      "category": "films",
      "pending": 0,
      "imported": 0,
      "skipped": 0,
      "missing": 0,
      "newReleasePending": 0
    }
  ]
}
```

- The route reads only counts. It sends no provider requests.
- Only `tmdb` has a queue. Another provider returns `400`.

### Detail refresh

The Detail refresh section has one job card for each provider in the refresh targets. Now this is
only Smotret.

### Descriptions

The Descriptions section has the job card of the English description job.

### Feature jobs

A feature spec can add catalog jobs to the panel. The feature spec lists its jobs, their `job` values, their start rules and its panel section. The panel applies these general rules:

- Each feature job has a [job card](#job-card) in the feature section and in Overview.
- The routes follow one pattern for each feature: `GET catalog/admin/{feature}?job=` returns the latest job with the job card fields and `nextRunAt` for a scheduled job. `POST catalog/admin/{feature}` with `{ "job": "…" }` starts the job, or returns the active job. `POST catalog/admin/{feature}/stop` with `{ "job": "…" }` follows the [stop routes](#stop-routes) rules. An unknown `job` value gets `400`.
- The start and stop actions follow [Actions](#actions). A one-time job asks for confirmation before it starts.
- [Job history](#job-history) takes the feature name as its `type` value.
- A feature job can keep its own job table, with one durable row for each run and the job card fields. This is an exception to the "no tables and no columns" rule of Job history.

### Job history

The panel shows the history of import, refresh, description and [feature](#feature-jobs) jobs. Nothing deletes job rows, so
the history uses the stored rows. This spec adds no tables and no columns, except the feature job tables of [Feature jobs](#feature-jobs).

`GET catalog/admin/jobs` lists jobs, newest first.

| Parameter  | Rule                                                          |
| ---------- | ------------------------------------------------------------- |
| `type`     | Required: `import`, `refresh`, `enrichment` or a feature name |
| `provider` | Optional. Without it, the route returns all providers.        |
| `kind`     | Optional, import only: `full`, `new-series` or `daily-update` |
| `state`    | Optional: one job state                                       |
| `limit`    | 1–100. Default 50.                                            |
| `cursor`   | Optional. The `nextCursor` of the previous page.              |

- Each item has the job card fields and `durationSeconds`. `durationSeconds` is null for an
  unfinished job.
- The response has `items` and `nextCursor`. `nextCursor` is null on the last page.

`GET catalog/admin/jobs/daily` returns `days`: one row for each UTC day, oldest first.

| Parameter  | Rule                                                          |
| ---------- | ------------------------------------------------------------- |
| `type`     | Required: `import`, `refresh`, `enrichment` or a feature name |
| `provider` | Optional                                                      |
| `days`     | 1–90. Default 30. The last day is today.                      |

Each row has these values for the jobs that started on that day:

| Value             | Rule                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------------ |
| `date`            | `YYYY-MM-DD`, UTC                                                                                            |
| `runs`            | Number of jobs                                                                                               |
| `states`          | Number of jobs for each state                                                                                |
| `counts`          | Sum of each outcome count                                                                                    |
| `entries`         | Sum of `entries`                                                                                             |
| `pauses`          | Each upstream provider pause with a `pausedUntil` in the future. Internal rows of the jobs are not included. |
| `durationSeconds` | Sum of the durations of finished jobs                                                                        |

- A day without jobs has a row with zeros.
- The server calculates the rows in SQL. It does not send all job rows to the client.
- A job that runs across midnight counts on the day of `createdAt`.

### Charts

The panel shows these charts. Follow the dataviz rules of the website design system.

| Chart                   | Data                      | Form                                         |
| ----------------------- | ------------------------- | -------------------------------------------- |
| Outcomes by day         | `jobs/daily` `counts`     | Stacked bars, one color for each outcome     |
| Runs by day             | `jobs/daily` `states`     | Stacked bars: succeeded, failed, cancelled   |
| Run duration            | `jobs` `durationSeconds`  | One bar for each run, newest on the right    |
| Library entries updated | `jobs/daily` `entries`    | Bars                                         |
| Import queue            | `import/queue`            | One horizontal stacked bar for each category |
| Kinopoisk budget        | `posters` `kinopoiskDays` | Bars of used requests, a line at the limit   |
| Poster store            | `posters` `store`         | A meter with the worker share and the cap    |

- Each chart has a table view with the same values.
- Each chart by day has a period control: 7, 30 or 90 days. The default is 30 days. The Kinopoisk budget chart has 7 or 30 days, because the posters route keeps 30 days.
- A chart without data shows "No jobs in this period".

These values are not available. The panel does not show them:

- Progress inside one run over time. A job keeps only its current totals.
- A progress bar for import, refresh and description jobs. These jobs keep no total.
- The provider request rate over time. `ProviderRequestSlot` keeps only the last minute.
- Waiting time compared with running time. A job keeps only the number of pauses.
- The titles that failed in an import. Sentry keeps these warnings.

### Posters

`GET catalog/admin/posters` returns the poster worker and poster store state. It sends no provider
requests.

| Field            | Source                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `store`          | `usedBytes`, `maxBytes`, `workerMaxBytes` of the [poster store](catalog-posters.md#poster-store)                          |
| `files`          | `states` (`downloading`, `stored`), `origins` (`worker`, `resolve`) and `pinned`: numbers of `CatalogPoster` rows         |
| `lastRunAt`      | The last `CatalogScheduledRun` start of the poster worker, or null                                                        |
| `nextRunAt`      | The next scheduled start, or null                                                                                         |
| `kinopoiskToday` | `requestsLimit`, `requestsUsed`, `posterRequests`, `exhausted` and `resetAt` of the current `KinopoiskDayBudget`, or null |
| `kinopoiskDays`  | The same values for each budget of the last 30 days, and `date`: the UTC date of `resetAt`                                |
| `pauses`         | Each `ProviderPause` row with a `pausedUntil` in the future                                                               |

- The Posters section shows these values. It has no actions.
- Nothing deletes `KinopoiskDayBudget` rows, so the 30 days are available.

### Genres

The Genres section shows mappings in a table. It shows open conflicts above the table.

- Use the provider filter to select a provider or show all providers.
- Use the status filter to show all statuses, unverified mappings, verified mappings or open conflicts.
- The URL keeps the filters in the query parameters `provider` and `status`. A default value has no parameter.
- The table shows the provider, stored English label, stored Russian label, mapped genre and actions.
- The provider cell gives the external ID in its description.
- A conflict shows its proposed key and its reason.
- The genre picker uses `GET /api/v1/catalog/genres`. It starts at the mapped genre.
- Enable Map when the selected genre differs from the mapped genre.
- Show Cancel while a new selection is pending. Cancel restores the mapped genre.
- Show Verify for an unverified mapping. Show Verified after a successful verification.
- Use separate controls to select the refresh provider and language. Start with TMDB and English.
- The refresh provider list has only the providers with a genre list reader. Now this is only TMDB.
- Refresh only the selected provider and language. Show the imported count, the unresolved count and the new conflicts.

`GET catalog/admin/genres/review` accepts an optional provider filter. By default, it returns
unverified mappings and open conflicts. Set `includeVerified=true` to also return verified mappings.
The Genres section uses this option.

#### Resolve a conflict

`POST catalog/admin/genres/conflicts/{conflictId}/resolve` takes `{ "action": "…", "genreKey": "…" }`.

| Action            | Result                                                                                                                              |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `keep-current`    | The mapping does not change. Needs a current genre.                                                                                 |
| `accept-proposed` | The provider genre maps to the genre with `proposedKey`. For `target-missing`, the route makes this genre from the conflict labels. |
| `map`             | The provider genre maps to the existing genre with `genreKey`. `genreKey` is required.                                              |

- Each action sets `reviewedAt` of the conflict. It also sets `reviewedAt` of the other open
  conflicts of the same provider genre.
- A new genre uses the [genre label rules](catalog-spec.md#genres). When a language has no label,
  both labels use the same text.
- `keep-current` without a current genre returns `409`.
- An unknown `conflictId` or `genreKey` returns `404`. A reviewed conflict returns `409`.
- The route returns the changed mapping and `entriesStale: true` when a mapping changed.

#### Review a mapping

`POST catalog/admin/genres/mappings/{provider}/{externalId}` takes `{ "action": "…", "genreKey": "…" }`.

| Action   | Result                                                              |
| -------- | ------------------------------------------------------------------- |
| `verify` | The mapping becomes verified. The internal genre does not change.   |
| `map`    | The mapping gets the genre with `genreKey`. `genreKey` is required. |

- `verify` is the meaning review of the [verification rule](catalog-spec.md#genres). It sends no
  provider request. The provenance records `review: "operator"`.
- `map` keeps `verified` as it is.
- An unknown mapping or `genreKey` returns `404`.
- The route returns the changed mapping and `entriesStale: true` when the genre changed.

#### After a mapping change

- A mapping change does not change stored snapshots. The panel shows "Publish catalog data to
  library entries" when a route returns `entriesStale: true`.
- The button calls `POST catalog/admin/refresh/entries`. See [Library entries](#library-entries).

### Library entries

The Library entries section has the action "Publish catalog data to library entries". It shows
the result `items` and `entries`.

### Search cache

The Search cache section has a provider select with "All providers" and a Clear button. It shows
the number of removed search pages.

### Decisions

| Item                 | Decision                                                                                                   |
| -------------------- | ---------------------------------------------------------------------------------------------------------- |
| Chart library        | The website has no chart library. The panel draws the charts in SVG. Do not add a chart library.           |
| Publish after review | A genre resolve does not run `refresh/entries` automatically. One publish after several changes is better. |
| Action audit         | The server keeps no record of operator actions.                                                            |

## Verification

API tests:

- `GET /auth/me` returns `operator: true` only for an account in `CATALOG_OPERATOR_ACCOUNT_IDS`.
- Each new route returns `403` for a signed-in account that is not an operator.
- A stop route sets the active job to `cancelled`, keeps its counts and does not start a new record.
- A stop route without an active job returns the latest job without a change.
- A new import after a cancelled TMDB first scan continues from the queue.
- `jobs` pages with `cursor` return each job one time, newest first.
- `jobs/daily` returns one row for each day of the period, with zeros for days without jobs.
- A feature start route starts each job one time and returns the active job on a second start. An unknown `job` gets `400`.
