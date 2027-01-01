# Library API

## Purpose

This document defines owner library data, library operations, the public library and
server backup and restore. [Domain contract](domain-contract.md) owns shared models.
[Backend](backend.md) owns the shared API rules. [Accounts and sessions](auth.md) owns
authentication.

## Library data

### Entry identity

CRUD addresses immutable entry UUIDs. A client can generate the UUID. Keep owner,
category, optional internal `catalogId` and provider references separate.
Equal provider numbers do not prove identity. Entry IDs stay reserved after deletion.

### Ownership

Get the owner from the authenticated credential. Never use a submitted owner ID or entry ID
to select the owner.

Website library requests include `X-Filecab-Owner` as an account precondition.
Authenticate the session first. If the header differs from the session owner, reject the
request before any read or write. The header does not select an owner or give access.

An owner can have only one active entry for each internal catalog item.

### Viewing sources

Keep viewing sources separate from catalog links. Normalize them with
[Source normalization](domain-contract.md#viewing-source-normalization).
An entry has at most one link. One normalized link can belong to only one active entry
for each owner. The extension applies this rule in its local database: it removes the link
from the other entry and sends both changes. A website edit can remove a link. A local import or restore can add one. The server stores the links in the entry documents and does not check them.

### Transactional persistence

- Each library write locks the owner `UserLibrary` row until commit.
- The same transaction increments a bigint owner revision for each changed document.
- The transaction stores the server document in the change history.
- An entry with a catalog link stores no snapshot, in the entry and in the change history.
  Reads take the snapshot from its `CatalogItem`. An entry without a catalog link stores its
  own snapshot.
- The entry row keeps the hash of the catalog snapshot that it was last published with. A
  catalog refresh publishes the entries whose hash is different. See
  [Details and safe enrichment](catalog-spec.md).
- Versions and revisions cross the service boundary as decimal strings.
- No-op edits keep the timestamps and the revision.
- Any failure rolls back documents, claims, history and revisions together.

A database uniqueness constraint, scoped to the owner, protects active catalog associations.

A deleted entry keeps its complete document but releases its active catalog claim. Restore
fails atomically if another entry now claims the same catalog identity.

Catalog references are unique by source and exact string ID. Genre mappings keep
their language and provenance. Snapshots keep titles and descriptions as language maps and
only genre keys. Genre labels are `{ ru, en }` in the genre list.

`User` owns account identity and sessions. A separate one-to-one `UserLibrary`, keyed by
owner UUID, owns the revision, entries and change history. Account creation creates the
library in the same transaction. Account deletion cascades through the library to entries,
sources, history and the [feature owner data](#feature-routes-and-owner-data).

The Prisma schema documents each model, JSON payload shape, ownership relation and
ordering rule. Describe SQL-only constraints next to their Prisma field or model and
refer to their migration. Comments must show which guarantee the database enforces and
which guarantee the mutation service enforces.

## Library operations

All `/api/v1/library` routes require authentication. All mutations use the common owner
transaction and change feed. Manual and stored-library operations must work when catalog
providers are unavailable.

### Read the library

`GET /library` returns `{ schemaVersion: 1, revision, entries }` from one RepeatableRead
transaction. The revision and the entries are from the same committed snapshot.

- Include hidden entries. Exclude tombstones.
- Sort by entry UUID for a stable transport order. This order is not a display order.
- Reject request bodies and all query parameters, including filters, order and pagination.

Reads return complete entries with snapshots: `GET /library`, `GET /library/entries/:entryId`,
the public library and the replication pull.

Mutations return compact entries. A compact entry with a catalog link has no `snapshot`. The
client keeps the snapshot that it already has: from its cache, from the catalog record of a
create or an association, or from its local database. A compact entry without a catalog link
has its snapshot. Mutations are create, update, delete, restore, catalog and merge apply and the
replication push. A backup restore returns the complete library, because the client has no
snapshots of the restored entries.

`GET /library/entries/:entryId` returns an active owned entry. Otherwise it returns a
404 that does not show if the entry exists.

Clients filter, sort and paginate the owner library in their local database. See
[Library browsing](functionality.md#6-library-browsing) and [Local storage](local-storage.md).
The extension and the website use `GET /library` as the replication snapshot.

### Create

`POST /library/entries` accepts editable fields, a required category, an optional entry
UUID and an optional internal catalog UUID.

- The server generates a UUID when the request has none.
- The server copies metadata only from its catalog store.
- Reject a submitted owner, snapshot, timestamp, version or deletion state.
- A manual entry requires a nonblank user title. Keep the exact input.
- A catalog entry can have an empty title. Its catalog item must exist and have the same category.

### Update, delete and restore

`PATCH /library/entries/:entryId` requires a canonical positive decimal-string
`expectedVersion` and accepts editable fields.

- A PATCH cannot change the catalog identity or the snapshot.
- A manual title must stay nonblank after an edit or a merge.
- Clearing rules are in [Mutation semantics](domain-contract.md#mutation-and-clearing-semantics).

`DELETE /library/entries/:entryId` and `POST /library/entries/:entryId/restore` accept
only `expectedVersion`. They return the complete resulting document, including the tombstone.

Delete writes a tombstone. Undo follows [LIB-07](functionality.md#6-library-browsing). Restore checks ownership,
version and the current catalog claim. It restores the exact entry.

Semantic edits update the modification time. No-ops and catalog refresh do not.
Client timestamps never set the replication order.

### Merge

| Operation | Preview                        | Apply                        | Input                                                         |
| --------- | ------------------------------ | ---------------------------- | ------------------------------------------------------------- |
| Merge     | `POST /library/merges/preview` | `POST /library/merges/apply` | Survivor and removed UUIDs, both versions, chosen user fields |

Preview rules:

- Check ownership, active state, category and catalog compatibility.
- Do not change entries, revisions or history.
- Keep the link of the entry with the latest modified time. If that entry has no link, keep the link of the other entry.
- Category changes and source replacement are separate operations.
- Return the before and proposed documents. Proposed documents have a null `serverVersion`.
- Return a token that expires after five minutes. The token is an HMAC bound to the owner, operation, both versions and documents, and the chosen fields.

Apply rules:

- Accept the same input and the preview token.
- Check the signature, expiry, owner, choices and current versions inside the library transaction that applies the change.
- Fail atomically on changed choices, stale versions or conflicting identities.
- A merge keeps the survivor UUID and publishes the removed entry as a tombstone.

Preview tokens appear only in request and response bodies. Never log them.

### Catalog association

`POST /library/catalog/preview` accepts an entry ID, its expected version, an internal
catalog ID and optional chosen user fields. It can also accept a merge entry ID and its version.

- Load catalog metadata on the server. Never accept a client catalog snapshot.
- Reject a category conflict or a different existing catalog ID.
- Return the before and proposed entries with an expiring confirmation token.

`POST /library/catalog/apply` checks the same input, token and entry versions again.
It applies the association or merge in one owner transaction. It publishes the donor
tombstone before the survivor. The survivor keeps its UUID and creation time.

## Feature routes and owner data

A feature spec can add routes under `/library` and its own owner data. The feature spec owns the
routes, the data and their rules. These general rules apply:

- Feature routes follow [Ownership](#ownership): a signed-in session, the owner from the credential and the `X-Filecab-Owner` precondition.
- Feature owner data is private unless the feature spec says otherwise. It is not in the public library, the change feed of [replication](replication.md) or the backup.
- When a library write must keep feature data consistent, the feature spec names the rule. The [common owner transaction](#transactional-persistence) runs it. Create, update, delete, restore, merge, backup restore and the replication push all use this transaction.
- Feature owner data belongs to the account. [Account deletion](auth.md#account-deletion) removes it.

## Public library

### Username

An owner can set a username in Settings. The username is the address of a public
read-only copy of the owner's server library. The website route is `/u/:username`, for
example `/u/anna`. There are no share tokens or share links to
manage.

- A username has 3 to 32 characters: lowercase Latin letters, digits, `-` and `_`. It starts with a letter or a digit.
- Store the username in lowercase. Compare usernames without case. A username belongs to one account only.
- A username that another account uses gets a `CONFLICT` error.
- An empty username turns public access off. This is the default.
- A changed username stops the old address at once. The new address works at once.
- Account deletion removes the username.

| Operation     | Route                                            | Access                                |
| ------------- | ------------------------------------------------ | ------------------------------------- |
| Read username | `GET /account/username`                          | Owner session                         |
| Set or clear  | `PUT /account/username`                          | Owner session, `{ username: string }` |
| Public page   | `GET /public/libraries/{username}/entries`       | Anonymous                             |
| Public count  | `GET /public/libraries/{username}/entries/count` | Anonymous                             |
| Public list   | `GET /public/libraries`                          | Anonymous                             |

The extension uses the signed-in account for username requests. The public page shows
the server library of that account. A device link controls synchronization only.
The extension sends username requests through the worker with the `read-username`
and `save-username` operations. `WXT_PUBLIC_WEBSITE_ORIGIN` gives the extension the
website origin for the public address.

### Shared data

| Include                                                                     | Exclude                                                |
| --------------------------------------------------------------------------- | ------------------------------------------------------ |
| User title, category                                                        | Hidden and deleted entries                             |
| Catalog snapshot: titles, both poster links, year, format, genres           | Notes and viewing URLs                                 |
| Catalog descriptions and their sources, episode totals, ratings, references | Entry UUIDs, catalog IDs and server versions           |
| Status, rating, progress, creation and modification times                   | Account and email data, sessions, replication metadata |

Shared progress can be null. Null means [unknown progress](domain-contract.md#episode-progress).

Catalog IDs are not secret. A stored file path in a poster link contains the catalog ID.
Shared data has no separate catalog ID field.

The shared data of one title is `PublicEntry`. See [Public library pages](#public-library-pages) for the response.
The account routes return `AccountUsername`: `{ schemaVersion: 1, username: string | null }`.

The public route gives no write, owner lookup or sync access. Public pages have no
persistent offline library.

### Public library pages

Use the two public read routes above. During migration, keep the existing
`GET /public/libraries/{username}` response for older clients. Deploy both new routes
before the website uses them. Remove the old route only after the clients migrate.

Use the [shared library rules](domain-contract.md#library-queries). Apply visibility
rules before search, filters, sorting, counts and pagination. Never use comments,
hidden entries or deleted entries to select public matches or calculate totals.

| Parameter                 | Rule                                                                         |
| ------------------------- | ---------------------------------------------------------------------------- |
| `category`                | Required. Use `anime`, `films` or `tv`.                                      |
| `q`                       | Optional search text, up to 200 characters.                                  |
| `status`, `excludeStatus` | Repeat the parameter for each included or excluded status.                   |
| `genre`, `excludeGenre`   | Repeat the parameter for each included or excluded genre key.                |
| `ratingFrom`, `ratingTo`  | Optional integers from 1 to 10.                                              |
| `yearFrom`, `yearTo`      | Optional integers from 1 to 9999.                                            |
| `sort`                    | `added` (default), `updated`, `title`, `year`, `rating` or `status`.         |
| `order`                   | `asc` or `desc`. The default is `desc`.                                      |
| `page`                    | Start at 1. The default is 1. Return the last page for a larger page number. |
| `size`                    | From 1 to 50. The default is 20.                                             |
| `locale`                  | Use `en` or `ru` for the displayed title and title order.                    |

The website reads the [library URL](functionality.md#6-library-browsing) first.
Use the same keys and repeated values, for example
`q=moon&status=planned&status=process&excludeGenre=drama&sort=updated`.
Add the route category, current locale and effective page size to page requests.
Do not send layout parameters. Reject unknown API parameters and invalid values
with `VALIDATION_ERROR`. Ignore duplicate values of a repeated filter.

Use the same SQL conditions for public pages and draft counts. Apply search, filters,
sort order and page limits in PostgreSQL. Use the catalog snapshot for linked entries.
Return only the requested page of documents to the API. Read category counts and genre
keys as aggregates. For a draft count, read only the number of matches.
Use the local library query as the reference for the results. Sort by the user title
first. If it is empty, use the catalog title for the locale.

Search the user title and all snapshot titles without regard to case. Treat
`%` and `_` as literal characters. Use numeric ICU title order with base
sensitivity for the selected locale. Use the internal entry ID to resolve ties.
Never return the ID. Use one consistent database view for all fields of a response.

The page route returns `PublicLibraryPage`.

| Field           | Value                                                                    |
| --------------- | ------------------------------------------------------------------------ |
| `schemaVersion` | 1                                                                        |
| `username`      | The stored username                                                      |
| `entries`       | The public entries on this page as `PublicEntry[]`                       |
| `page`, `size`  | The returned page and its size                                           |
| `total`         | The number of matches before pagination                                  |
| `pages`         | The number of pages, at least 1                                          |
| `counts`        | The number of shared titles in each category before search and filters   |
| `genres`        | The shared genre keys in the selected category before search and filters |

Remove an unknown genre from the URL only after the current category returns its
genre keys. Repeat the query if the filters change.

The count route accepts only `category`, `q` and the status, genre, rating and year
filters. Apply the same visibility, search and filter rules as the page route.
Return only `PublicLibraryCount` with `{ schemaVersion: 1, total: number }`.
Skip sorting, pagination, entry serialization and genre collection.

### Public libraries list

`GET /public/libraries` lists the accounts that have a username. A username puts the
library in this list. There is no separate setting.

- List only the libraries that have one or more titles in the shared projection.
- `query` selects the usernames that contain the text, without case. `%` and `_` have no special meaning. The maximum length is 32 characters.
- `sort` is `updated`, `titles` or `username`. The default is `updated`: the latest title change first. `titles` puts the largest library first. `username` uses alphabetical order. Equal values use the username order.
- `page` starts at 1. A page has 24 libraries. `hasMore` tells if a next page exists.
- An unknown parameter or a value that is not valid gets `VALIDATION_ERROR`.

The response is `PublicLibraryList`: `{ schemaVersion: 1, libraries: PublicLibrarySummary[], page, hasMore }`.

| Summary field | Value                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------ |
| `username`    | The stored username                                                                                    |
| `updatedAt`   | The latest modification time of the shared titles                                                      |
| `counts`      | The number of shared titles for each category                                                          |
| `posters`     | A maximum of five `{ posterUrl, posterUrlRu }` pairs, from the titles that changed last                |
| `watching`    | The user title and the catalog titles of the `process` title that changed last, or null if none exists |

Compute each field only from the shared projection. A hidden or deleted title must not
change a count, a time, a poster or `watching`.

- A poster pair comes from a title with one or more poster links. The client selects the link as in [Client selection](catalog-posters.md#client-selection).
- Assumption: the design plan does not give the shape of `posters`. This section defines it.
- The pair shape does not change the API version. See [API versions](backend.md#api-versions).

### Freshness and privacy

- Anyone can see a public library. The public libraries list shows it. Settings tells the owner this before they save a username.
- Serve committed data with `Cache-Control: no-store`, `noindex` and a restrictive referrer policy.
- Exclude public libraries and their list from search engines and sitemaps.
- An unknown username and an empty username get the same not-found response.
- Limit the rate of public library requests from one client to 180 for each minute. The list, page, count and legacy routes share this limit. More requests get `RATE_LIMITED` with `Retry-After`.
- Invalid username formats get the same not-found response.

A cleared or changed username blocks later requests. It cannot remove content that a
viewer already saw or copied.

## Backup and restore

These rules apply to direct server backup requests. Both clients use
[local backup and restore](local-storage.md#backup-and-restore) from Settings.

Use the [backup rules](functionality.md#8-backup-and-restore) and the
[v1 format](domain-contract.md#backup-format).

- Reject backup bodies larger than 10 MiB before parsing.
- Export and restore keep both [poster links](domain-contract.md#posters) of the snapshot. The server sets the snapshot again on restore, so the links come from the catalog item.
- Bind restore confirmation to the owner, payload digest and library revision.
- An empty replacement needs a separate confirmation.
- Apply the replacement atomically and publish tombstones. A failure keeps the library unchanged.
- Set server versions again through the common mutation service. Never trust versions from a backup.
- Ordinary synchronization never replaces the complete library.

| Operation | Route                          | Body                                                   | Result                     |
| --------- | ------------------------------ | ------------------------------------------------------ | -------------------------- |
| Export    | `GET /library/backup`          | None                                                   | `Backup` of active entries |
| Preview   | `POST /library/backup/preview` | `Backup`                                               | `BackupPreview`            |
| Restore   | `POST /library/backup/restore` | `backup`, `confirmationToken`, optional `confirmEmpty` | `OwnerSnapshot`            |

Validation:

- DTO validation rejects unknown fields, wrong types, bounds and enums. Issue paths start with `entries` and the entry index.
- Each link is an absolute HTTP or HTTPS URL without credentials. `normalizedUrl` must equal the `generic-v1` result.
- Reject duplicate entry UUIDs, catalog IDs and normalized links in the file.
- A manual entry needs a title. A catalog ID must exist in the server catalog with the same category.
- An entry UUID that belongs to another owner is not available.

Preview:

- The preview compares the backup with the active library. It reports the counts of current, incoming, added, updated, unchanged and removed entries.
- A conflict is an updated entry whose current `updatedAt` is later than the backup copy.
- The confirmation token is signed and expires after 5 minutes. It binds the owner, the SHA-256 digest of the canonical backup and the library revision.

Restore:

- Restore checks the token, the digest and the revision again under the owner lock. A change after the preview returns `CONFLICT`.
- A backup without entries needs `confirmEmpty: true`.
- One transaction publishes tombstones for removed entries first, then the added and updated entries. Unchanged entries keep their versions.
- Each published entry gets a new server version and a change record. The server stores its catalog snapshot. A manual entry gets an empty snapshot. Timestamps come from the backup.

## Verification

Test ownership, identity collisions, concurrent duplicates, stale versions, atomic source
moves, merges and restores, delete and Undo, public library privacy and revocation,
database migrations and backup recovery.

Run the same filter and sort cases against local data and the public API with the
same public fields. Test both locales, numeric titles, missing values, ties across
pages, repeated filters, literal search characters and an empty result. Check that
private comments and hidden or deleted entries cannot affect any public field or
draft count. Test the shared rate limit and username revocation on both routes.
