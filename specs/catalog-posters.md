# Catalog posters

## Purpose

This document defines the two poster links of a catalog snapshot, the client selection,
the resolve route, the poster worker, the Kinopoisk poster budget and the poster store.
[Domain contract](domain-contract.md#posters) owns the snapshot fields and their merge rule.
[Kinopoisk Dev](integration-kinopoisk-spec.md#poster-lookup) owns the batch lookup and the
day budget of the provider.

TMDB images do not load reliably in Russia. So each snapshot keeps a global link and a link
that works in Russia. The client selects one at display time.

## Requirements

### Poster links

| Field         | Use                         | Value, in order of preference                             |
| ------------- | --------------------------- | --------------------------------------------------------- |
| `posterUrl`   | Global link, outside Russia | TMDB image URL, else Kinopoisk URL, else stored file path |
| `posterUrlRu` | Link that works in Russia   | Kinopoisk URL, else stored file path                      |

| Link             | Format                                                               |
| ---------------- | -------------------------------------------------------------------- |
| TMDB image URL   | `https://image.tmdb.org/t/p/w342/<file>`. Filecab does not proxy it. |
| Kinopoisk URL    | A URL on a Kinopoisk image host                                      |
| Stored file path | `/posters/{catalogId}.jpg`. A path without an origin.                |

- A stored file path is relative to the API origin. The client adds the API origin before it loads the image. All other links are absolute URLs.
- The stored file route is outside `/api/v1`. A new API version does not change stored links. See [API versions](backend.md#api-versions).
- A stored file path stays in the snapshot when the file is missing. The [resolve route](#resolve-route) gets the file.

- Kinopoisk image hosts are `*.svc.cdn.yandex.net` and `avatars.mds.yandex.net`. A Kinopoisk result with an `image.tmdb.org` URL is not a Kinopoisk URL.
- A Smotret series uses its current poster URL in both fields. Filecab never downloads a Smotret poster.
- A title without a poster at any source has null in both fields.
- A stored Kinopoisk item that matches a TMDB title keeps its Kinopoisk URL in `posterUrlRu`. Its `posterUrl` becomes the TMDB URL, or keeps the Kinopoisk URL when TMDB has no poster.
- A new TMDB item gets the TMDB URL in `posterUrl` and the stored file path in `posterUrlRu`.
- A change of `posterUrlRu` changes the snapshot hash. Linked library entries get the new snapshot with the next pull. See [Details and safe enrichment](catalog-spec.md#details-and-safe-enrichment).
- A download or an eviction does not change `posterUrlRu`. So it publishes no library entries.

### Client selection

- The client finds its poster mode one time in each session. It loads one small known TMDB image with a 3-second timeout.
- A loaded image gives the global mode. A failure or a timeout gives the Russia mode.
- Keep the mode in memory for the session. Keep the last mode in local storage for the next start.
- The global mode uses `posterUrl`. The Russia mode uses `posterUrlRu`.
- When a stored file path fails, the card first sends one [resolve request](#resolve-route).
- When an image fails, the card tries the other link one time. Then it shows the poster fallback. This covers VPNs and a wrong mode.
- One shared hook, `usePosterSource(snapshot)`, does this for the library card, the popup card and the entry editor.
- Assumption: the client decides by reachability, not by GeoIP. A server GeoIP hint is optional.

### Resolve route

`POST /api/v1/catalog/posters/{catalogId}/resolve` gets the stored file of a title. The route
is an API operation and uses the API version. Snapshots never keep the route path.

1. A card loads the stored file path as an image. When the image fails, the card sends its own resolve request. The client sends no batch.
2. The client takes the catalog ID from the stored file path. It sends one request for each catalog item in a session.
3. When the file is not in the store, the server downloads the TMDB poster and stores it.
4. When the server returns a Kinopoisk URL, the client uses it in the result list and in the library view at once. This is display state, not a user edit. The next pull brings the same link in the snapshot.

- When the item already has a Kinopoisk link or a stored file, the server returns the link at once without a download.
- Assumption: an image failure does not give the HTTP status. So any failure of a stored file path sends the request. The [client limit](#server-limits) stops too many requests.

| Response                 | Meaning                                            | Client action                                  |
| ------------------------ | -------------------------------------------------- | ---------------------------------------------- |
| `200 { posterUrlRu }`    | The item has a Kinopoisk link or a stored file now | Load the returned link one time                |
| `202` with `Retry-After` | The download waits in the server queue             | Send the request again one time after the wait |
| `404`                    | No poster at any source                            | Show the poster fallback                       |
| `429`                    | The client limit                                   | Show the poster fallback                       |

- Open decision: the design plan names an `unavailable` result when the store is full of pinned files. It does not give the status code. This spec uses `404`.
- The resolve route never calls Kinopoisk.

### Server limits

| Limit                      | Rule                                                                                                                                                      |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deduplication in a process | One download promise for each catalog item. Concurrent requests for the item wait for the same download.                                                  |
| Deduplication in instances | The download claims the `CatalogPoster` row of the item first, with the state `downloading` and a claim time.                                             |
| Expired claim              | A claim older than 30 s is expired. Another instance can take it.                                                                                         |
| Download limiter           | `CATALOG_POSTER_DOWNLOADS_PER_SECOND`, default 4, and at most 4 downloads at the same time, for all instances.                                            |
| Limiter users              | The resolve route and the poster worker share the limiter. The route has priority.                                                                        |
| Wait                       | A request waits at most 10 s for a download slot. Then it gets `202` with `Retry-After: 5`.                                                               |
| Waiting requests           | At most 200 requests wait at the same time in each API instance. A request counts also when it joins a running download. More requests get `202` at once. |
| Client limit               | At most 120 resolve requests each minute for each IP address and each account. More requests get `429`.                                                   |
| TMDB errors                | On HTTP 429 or 403 from the TMDB image origin, stop all downloads for 1 hour. Return `202`. Report to Sentry.                                             |

- An instance that finds a fresh claim waits for it and reads the result.
- The limiter uses `ProviderRequestSlot`.

### Poster worker

A background worker finds Russia links in advance, most popular titles first. The
[job schedule](catalog-spec.md#job-schedule) starts it each day at the Kinopoisk budget reset,
`resetAt` from `GET /v1.5/token`. Before the first token read, use 21:00 UTC.

1. Select the titles whose `posterUrlRu` is a stored file path and that have no stored file or a [stale file](#stale-files). Library titles come first, then the order of `popularity`, highest first.
2. While the Kinopoisk poster budget permits, look up Kinopoisk posters in batches of 250 TMDB IDs. See [Poster lookup](integration-kinopoisk-spec.md#poster-lookup).
3. A found Kinopoisk URL becomes `posterUrlRu`. When the title also has a stored file, delete the file.
4. When the budget is used up, download the TMDB poster and store it, at the pace of the download limiter.
5. The next day, titles with stored files get another Kinopoisk lookup. The lookup order is: library titles, then other titles without a lookup, then other titles with an earlier lookup. In each group, use the order of `popularity`.

- The Kinopoisk poster budget is `KINOPOISK_POSTER_SHARE` of `KINOPOISK_DAILY_REQUESTS`. The default share is 50 %. The rest stays for Kinopoisk search and details.
- The poster worker uses the poster budget, except the parts that other users reserve. Other users take only their reserved parts. The [day budget](integration-kinopoisk-spec.md#poster-lookup) lists them.
- The worker can fill at most 80 % of `CATALOG_POSTER_MAX_BYTES`. The other 20 % stays for resolve requests.
- Only the worker calls Kinopoisk for posters.
- The worker runs until the queue is empty or the cap stops the downloads. Without Kinopoisk, it only downloads.

### Poster store

- Store files on disk, not in the database. `CATALOG_POSTER_DIR` must be outside the release directory, for example `/var/lib/filecab/posters`.
- The path is `<dir>/<first 2 characters of catalogId>/<catalogId>.jpg`. The content type keeps the source format.
- Write to a temporary file, then rename it.
- At startup, delete orphan files and orphan rows.

`CatalogPoster` has one row for each stored or claimed file:

| Column           | Value                                            |
| ---------------- | ------------------------------------------------ |
| `catalogId`      | The catalog item                                 |
| `state`          | `downloading` or `stored`                        |
| `claimedUntil`   | The end of the claim                             |
| `byteSize`       | The file size                                    |
| `contentType`    | `image/jpeg`, `image/png` or `image/webp`        |
| `pinned`         | True when a library entry links the catalog item |
| `origin`         | `worker` or `resolve`                            |
| `createdAt`      | The time of the download                         |
| `lastAccessedAt` | The last read. Update it at most once an hour.   |
| `sourceFile`     | The TMDB file name of the download               |

- The sum of `byteSize` is the store size.
- Accept only `image/jpeg`, `image/png` and `image/webp`, at most 1 MB.
- A TMDB file name must match `^[A-Za-z0-9]+\.(jpg|png)$`. The server never fetches an origin other than the TMDB image origin.
- Serve a file with `Cache-Control: public, max-age=2592000`.
- The route `GET /posters/{catalogId}.jpg` serves the files without sign-in.
- A request for a file that is not in the store returns `404` with `Cache-Control: no-store`. The client then sends a [resolve request](#resolve-route).

### Stale files

A stored file is stale when `sourceFile` is not the file name in the TMDB `posterUrl` of the title.

- The worker and the resolve route download a stale file again, also when the file is pinned.
- Serve the old file until the new file is stored. When the download fails, keep the old file.
- A replacement can go above the 80 % share of the worker, up to the full cap.
- The path does not change. A browser that has the old image can show it until its cache copy expires, at most 30 days.

### Cap and eviction

- The size cap is `CATALOG_POSTER_MAX_BYTES`, default 10 GB.
- Before a new file goes over the cap, delete unpinned files in the order of last access, oldest first.
- Never delete a pinned file.
- An evicted file keeps the stored file path in `posterUrlRu`. The next display of the title sends a resolve request.
- When pinned files fill the cap, a resolve request gets `404`. Sentry gets one warning each day.

### Content security policy

The extension and website CSP `img-src` must permit the API origin, the TMDB image origin,
the Kinopoisk image hosts and the Smotret image hosts.

### Configuration

| Variable                              | Default | Owner                                                        |
| ------------------------------------- | ------- | ------------------------------------------------------------ |
| `CATALOG_POSTER_DIR`                  | None    | This file. Required when TMDB is enabled.                    |
| `CATALOG_POSTER_MAX_BYTES`            | 10 GB   | This file                                                    |
| `CATALOG_POSTER_DOWNLOADS_PER_SECOND` | 4       | This file                                                    |
| `KINOPOISK_POSTER_SHARE`              | 50 %    | This file                                                    |
| `KINOPOISK_DAILY_REQUESTS`            | 200     | [Kinopoisk Dev](integration-kinopoisk-spec.md#poster-lookup) |

- Assumption: `CATALOG_POSTER_DIR` is required only when TMDB is enabled. The design plan does not say this.

## Verification

- 1,000 parallel resolve requests for one title give one download, also with two instances.
- An expired claim is taken again.
- Requests above the limiter get `202` after the wait. More than 200 waiting requests get `202` at once.
- The IP address and account limit gives `429`.
- The worker takes library titles first, then popular titles.
- A Kinopoisk result with a foreign TMDB ID, a wrong type or a TMDB host is not used.
- The worker stops the Kinopoisk lookups when the poster budget is used up. Then it downloads.
- The worker stops at 80 % of the cap.
- A TMDB 429 stops all downloads.
- Eviction keeps pinned files and does not change `posterUrlRu`.
- A failed stored file path sends one resolve request. After `200`, the card loads the file.
- A rejected file name and a rejected content type.
- A Kinopoisk URL found later deletes the stored file.
- The client tries the other link one time after an image failure.
