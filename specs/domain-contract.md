# Shared domain contract v1

## Purpose

`packages/contracts` owns framework-independent models and domain rules.
[Functionality](functionality.md#3-domain-identity-and-validation) owns the product data rules.

## Representation

| Concern          | Rule                                                                                                                                                            |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Validation       | Shared models are types only. No runtime parsers and no client DTO validation. Server DTOs use class-validator and class-transformer without implicit coercion. |
| Identity         | UUIDs, provider IDs, timestamps, versions and cursors are primitive strings. No branded types or aliases. Keep sources, prefixes and leading zeros.             |
| Envelopes        | Use `schemaVersion: 1`. UTC timestamps include milliseconds.                                                                                                    |
| Versions         | Canonical decimal strings, at most 128 digits. Versions start at 1. Cursors start at 0. Guest and new entries have a null `serverVersion`.                      |
| Missing metadata | Use null scalars and null array collections. Never invent numeric zeros.                                                                                        |
| Metadata meaning | Keep category and format, declared and available episodes, personal and provider ratings, and original and localized text separate.                             |
| Language         | Request `Locale.En` or `Locale.Ru` explicitly. Display values report requested and actual language, provenance and origin: catalog, user or fallback.           |

## Library queries

Keep the filter models, sort keys, directions, parameter names and status order in
`packages/contracts`. Use the [library rules](functionality.md#6-library-browsing)
for both clients and the public API. Keep server request validation in the API.

- Use one ordered list for editor chips, status dropdowns and ascending status sort. The order is `planned`, `process`, `complete`, `drop`, `hide`. Reverse these ranks for descending order. Keep a missing status last in both directions. No status is a separate control that clears the value.
- Use the same range bounds, inclusion and exclusion rules, title selection and tie order on both clients and the server. Treat a rating of zero as missing. Use the entry ID in ascending order for equal sort values.
- Apply public visibility rules first. Use only the public fields for search. The internal ID can resolve ties but must stay private.
- Use the local query in `packages/contracts` as the reference for the public SQL query. Share the status order, page bounds and test cases.
- Define `PublicLibraryQuery`, `PublicLibraryPage` and `PublicLibraryCount` as typed models. See [Public library pages](library-api.md#public-library-pages) for the fields.
- Share test cases between the local filter and sort tests and the public API integration tests. Keep test data outside the production exports.

## Viewing-source normalization

An entry has no viewing link or one viewing link. The link keeps its original URL and its
normalized URL. One normalized URL can belong to only one active entry of an owner.

- A save from the popup Page tab can add the link to an entry or replace the link of an entry. An import can add the link.
- Other edits cannot add or change the link. They can only remove it.
- When a Page tab save uses a link of another active entry, the link moves. One operation removes it from the other entry and adds it to the saved entry. Both entries get a new version.
- A merge keeps the link of the entry with the latest modified time. If that entry has no link, the merge keeps the link of the other entry.

The `generic-v1` policy:

1. Parse an absolute HTTP or HTTPS URL. Reject embedded credentials.
2. Change the scheme and host name to lowercase.
3. Serialize with the standard URL rules, which remove default ports.
4. Keep all other parts: scheme differences, path case, trailing slash, query parameters and their order, and fragments.

Do not treat HTTP and HTTPS as equal. Do not remove `www`. Exact matching uses the
serialized result.

Only fixture-verified host and path adapters can also change episode paths to title
paths or remove allowlisted tracking parameters. Keep the original URL. Version the
policy. A policy change must preview collisions and apply a migration. It must not
silently move ownership. Home and search URLs can be viewing sources, but they do not
prove media identity.

## Mutation and clearing semantics

An ordinary PATCH accepts `category`, `userTitle`, `status`, `rating`, `progress`,
`comment` and `sourceUrls`. `sourceUrls` holds at most one URL. In a PATCH it can repeat
the current link, be empty, or set a new link. Only the popup Page tab sends a new link.

| Input            | Meaning                   |
| ---------------- | ------------------------- |
| Field omitted    | No change                 |
| `status: null`   | Clear the status          |
| `rating: 0`      | Clear the personal rating |
| `progress: 0`    | Reset progress            |
| `progress: null` | Set unknown progress      |
| `comment: ""`    | Empty note                |
| `sourceUrls: []` | Remove the viewing link   |

The server accepts `progress: null`. No client sends it in this release. See [Episode progress](#episode-progress).

Null never clears a required category, title, identity or version. A PATCH cannot change
server timestamps, ownership or catalog provenance. Snapshot refresh is a separate
catalog operation.

- A no-op keeps timestamps and version.
- A semantic edit needs a server time that does not decrease and a version that increases.
- Entry changes and source changes commit together.
- Setting a catalog association requires resolution and duplicate and category checks.
- Removing a catalog association keeps the snapshot, UUID and user fields. The entry then needs a valid manual title.
- A metadata refresh is not a user edit. It keeps user fields, known metadata and other translations.

## Episode progress

`progress` is the count of watched episodes of an entry: `progress: number | null`.

| Value             | Meaning                                  |
| ----------------- | ---------------------------------------- |
| Integer 0 or more | The owner watched this count of episodes |
| `0`               | The owner watched no episodes            |
| `null`            | The count of watched episodes is unknown |

- Null and 0 are different values. Never change null to 0 or 0 to null.
- The field is always present. A missing `progress` field is not valid. Do not use `undefined`, because JSON drops an undefined field.
- The server and every client read, store, replicate, back up, restore and import null without change.
- In this release, no client action writes null. A later feature writes it. Release the null support first, so that an installed extension does not reject a pulled entry with null progress.
- A merge and a conflict comparison treat null as a separate value. Null differs from every number.

## Matching

Match in this order: catalog identity, then equal references, then saved sources. Report
contradictions and category conflicts deterministically. Two references with the same source
and different IDs contradict each other.

## Replication models

- `ConflictReason` values: `VERSION`, `IDENTITY`, `SOURCE`, `CATEGORY`.
- Checkpoints contain a cursor and an entry ID.
- Push rows contain an assumed document and a proposed document. A batch has at most 100 rows.
- Reject duplicate or mismatched IDs and invalid batches.
- Pull includes tombstones. Private snapshots include hidden entries and exclude tombstones.
- Keep rejected intent separately.

## Backup format

A backup is `{ schemaVersion: 1, entries: [...] }`. Each entry keeps its UUID, optional
catalog ID, category, user fields, ordered sources, metadata with provenance and valid
creation and modification timestamps. A null `catalogId` identifies a manual entry.
A backup entry always has `progress`. Its value is an integer 0 or more or null. See [Episode progress](#episode-progress).

Exclude per-entry `schemaVersion`, `serverVersion`, deletion state, account data,
settings and credentials. Reject missing or invalid timestamps, unknown fields and old
formats. Product rules are in [Backup and restore](functionality.md#8-backup-and-restore).

The snapshot of a backup entry keeps both [poster links](#posters) and the
[description sources](#description-sources). Import accepts a backup without `posterUrlRu` or
`descriptionSources`: a missing `posterUrlRu` is null, and missing sources mean the catalog
provider. The backup stays at `schemaVersion: 1`. An older client rejects the new fields as
unknown fields. See [API versions](backend.md#api-versions) for the release order.

Snapshot genres are genre keys, for example `["adventure", "comedy"]`. Import rejects the genre
objects of earlier backups, `{ genreId, key, labels }`. Import rejects the title and description
lists of earlier backups. Export the backup again.
Import rejects the references of earlier backups, `{ namespace, entity, id, granularity,
provenance }`.

## Titles and descriptions

A snapshot keeps one title for each language code and one description for each app locale:

```json
{
  "titles": {
    "en": "Attack on Titan OAD",
    "ru": "Атака титанов OVA",
    "ja-Latn": "Shingeki no Kyojin OAD"
  },
  "descriptions": { "ru": "Описание", "en": "Description" }
}
```

- A title key is a language code: a lowercase language, an optional script in title case and an
  optional region in uppercase, for example `ru`, `ja`, `ja-Latn` or `pt-BR`. Use `ja` for `jp`.
- A title with the unknown tag `und` uses the script of its text: Cyrillic is `ru`, Latin is
  `en`. Drop it for other scripts.
- `short`, `short-ja`, `other` and other tags that are not languages are not title keys.
- A description key is `ru` or `en`. A description without a known language uses the script of
  its text: Cyrillic is `ru`, Latin is `en`. Drop other descriptions.
- When a provider gives several values for one key, keep the first value. Values are trimmed and
  not empty.
- A refresh replaces the values of the keys that it supplies and keeps the other keys.
- Titles have no provenance. Descriptions have a source for each language. See [Description sources](#description-sources). A snapshot has no separate original title.

## Description sources

A snapshot keeps the source of each description language in `descriptionSources`:

```json
{
  "descriptions": { "ru": "Описание", "en": "Description" },
  "descriptionSources": {
    "ru": { "source": "smotret" },
    "en": {
      "source": "wikipedia",
      "url": "https://en.wikipedia.org/wiki/Example"
    }
  }
}
```

| Field    | Rule                                                                           |
| -------- | ------------------------------------------------------------------------------ |
| `source` | A catalog provider key, `wikipedia` or `machine-translation`                   |
| `url`    | Optional. The absolute HTTPS URL of the source page. Required for `wikipedia`. |

- A description key without a source entry has the source of the catalog provider.
- The snapshot keeps no license name. A `wikipedia` description has the license CC BY-SA 4.0. Clients use this constant.
- A refresh from one source replaces only the descriptions and the source entries of its languages.
- Clients show the source line of a `wikipedia` or `machine-translation` description. See [Library UI](library-ui.md#attribution).
- Assumption: the design plan does not give the field name or the shape. This section defines them.

## Posters

A snapshot keeps two poster links: `posterUrl: string | null` and `posterUrlRu: string | null`.
[Catalog posters](catalog-posters.md#poster-links) owns the value order and the link formats.
A poster link is an absolute URL or a stored file path, for example `/posters/123.jpg`.

Merge rule for a provider refresh:

| Field         | Rank, highest first                             |
| ------------- | ----------------------------------------------- |
| `posterUrl`   | TMDB image URL, Kinopoisk URL, stored file path |
| `posterUrlRu` | Kinopoisk URL, stored file path                 |

- An incoming link replaces the stored link only when its rank is equal or higher.
- A null incoming link keeps the stored link.
- A Smotret poster URL has the highest rank in both fields. A Smotret series has no other links.
- A download or an eviction in the poster store does not change the poster links.

## Provider references

A reference identifies a record in a provider. It has only a source key and an ID:

```json
{
  "references": [
    { "source": "myanimelist", "id": "123" },
    { "source": "imdb", "id": "tt0133093" },
    { "source": "tmdb", "id": "movie/603" }
  ]
}
```

| Source        | ID format                                  |
| ------------- | ------------------------------------------ |
| `kinopoisk`   | Positive integer                           |
| `imdb`        | `tt` and digits                            |
| `tmdb`        | `movie/{number}` or `tv/{number}`          |
| `smotret`     | Positive integer, the Smotret Anime series |
| `shikimori`   | Positive integer, the Shikimori anime      |
| `myanimelist` | Positive integer, the MyAnimeList anime    |

- A source key is lowercase. The user interface shows a display name for each key.
- An ID is a string. Keep prefixes and leading zeros.
- TMDB uses the same numbers for movies and TV shows. The kind is part of the TMDB ID.
- A source and an ID identify one catalog item. Every reference identifies the catalog item,
  also a reference from a link on the page of another provider.
- References have no verification flag, granularity or provenance.
- Do not keep AniDB references. Smotret Anime gives one AniDB ID to different films and
  specials of one franchise.

`toBackup` builds a backup from active entries. `compareBackup` reports the counts and
conflicts of a replacement for the server and the extension. Neither is a parser.
Validation stays in the API DTOs and in the extension backup validator.

## Errors

HTTP errors include a numeric `status`, a boolean `retryable`, a stable code, a safe
message and a correlation ID. Keep forbidden, body size, content type, unavailable and
unexpected failures separate. Validation details never contain submitted values.

## Enums

- Keep each domain enum in its own module and re-export it.
- `SyncErrorCode` reuses `ApiErrorCode` values. Do not duplicate them.
- Use `SyncOperation` and `SyncDiagnostic` for operation names and safe diagnostics.
- Production code uses enum members. Derive allowlists with `Object.values`.
- Sanitization stays in the extension.
- Keep serialized values unchanged.
- Storage keys, UI text and private runtime constants stay in their application.

## Build

Server builds use generated contract declarations, so build contracts first. Tools that
compile DTO imports must enable NestJS-compatible legacy decorators.
