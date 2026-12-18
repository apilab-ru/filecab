# Plan: Public library pages and the local-first website library

## Goal

The website must not download the complete library on each page load.

- **Phase 1.** The server searches, filters, sorts and paginates **public libraries**. The website requests one page and one draft count at a time. This is [roadmap item 2](../roadmap.md#planned-architecture) and [Public library pages](../library-api.md#public-library-pages).
- **Phase 2.** The **owner library** on the website becomes local-first, with the same local library code as the extension. The website downloads the library one time and then replicates only changes. This is [roadmap item 1](../roadmap.md#planned-architecture) and [Local storage](../local-storage.md#platforms).

The extension keeps its local RxDB library and its replication. The phases are separate deliveries.

## Decisions

The owner made these decisions on 2026-12-18.

| Topic                 | Decision                                                                                                                                                                                                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Direction             | The owner library is local-first on both platforms. Server pagination applies only to public libraries. The server does not filter, sort or paginate the owner library.                                                                                                   |
| Routes                | Add new routes. Add `GET /public/libraries/{username}/entries` and `GET /public/libraries/{username}/entries/count`. Keep `GET /public/libraries/{username}` until the website uses the new routes, then remove it (API-07). Keep `GET /library`.                         |
| Draft count           | The filter panel shows "Show N titles". On a public library, a debounced request to the count route gives N. Show a loading placeholder while the request runs.                                                                                                           |
| Query contract        | Use one query contract and one SQL query builder. The API parameters use the keys of the library URL (LIB-06): `q`, `status`, `excludeStatus`, `genre`, `excludeGenre`, `ratingFrom`, `ratingTo`, `yearFrom`, `yearTo`, `sort`, `order`, `page`, `size` (1–50), `locale`. |
| First load of phase 2 | The website reads the complete owner library one time with `GET /library`. This is acceptable. Later loads read IndexedDB and pull only changes.                                                                                                                          |

## Spec conflicts and resolutions

| Conflict                                                                                                                                                                                                         | Resolution                                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [AC10](../functionality.md#12-release-acceptance) says that search covers descriptions. [LIB-02](../functionality.md#6-library-browsing) says that search does not cover descriptions.                           | LIB-02 is correct. Remove "descriptions" from AC10. The current code agrees with LIB-02.                                                                                                                                 |
| [LIB-05](../functionality.md#6-library-browsing) and [Library queries](../domain-contract.md#library-queries) require a fixed status order. The local sort compares localized labels (`t(status)`).              | Use the fixed rank `planned`, `process`, `complete`, `drop`, `hide` in the local sort and in SQL. This closes [roadmap item 3](../roadmap.md#planned-architecture). It is part of phase 1, because the tests are shared. |
| [Library queries](../domain-contract.md#library-queries) puts the filter models, sort keys, directions, parameter names and status order in `packages/contracts`. They are in `packages/library/src/models` now. | Move them to `packages/contracts` in phase 1. The API DTOs and the local filter use them.                                                                                                                                |
| [Catalog API boundaries](../catalog-spec.md#api-boundaries) says that library filters, sort and pagination run on the client over the complete owner library.                                                    | Keep it for the owner library. Add one sentence: the server applies them to public libraries.                                                                                                                            |
| [Read the library](../library-api.md#read-the-library) says that the website uses `GET /library` as the replication snapshot.                                                                                    | Keep it. The owner decided on 2026-12-18 that the website starts replication from `GET /library`. No spec change is necessary.                                                                                           |

## Not in this plan

These parts of the first draft are removed, because the owner library stays local-first:

- Owner routes for a page, a count, a catalog lookup or a batch of entries.
- A remote mode for owner data in `LibraryBrowser`, `FullPage`, `CatalogResult`, `useCatalogSelect`, `WorkspaceProvider`, `WorkspaceEditor`, `CatalogMatchSettings` and `useEntryUpdate`. With a local library, `state.rows` contains all entries again.
- An optimistic overlay on cached server pages.

## Phase 1: Public library pages

### 1.1 Specs

1. Correct AC10 and the catalog API boundary sentence, as in [Spec conflicts](#spec-conflicts-and-resolutions).
2. Do a check of [Public library pages](../library-api.md#public-library-pages) against this plan. Add only what is missing, for example the ICU collations and the effective snapshot of a linked entry.

### 1.2 Contracts (`packages/contracts`)

1. Move `LibrarySort`, `SortDirection`, `LibraryFilters`, `EMPTY_LIBRARY_FILTERS` and the URL parameter names from `packages/library`. Add the ordered status list. Keep the serialized values.
2. Add the typed models `PublicLibraryQuery`, `PublicLibraryPage` and `PublicLibraryCount`, with the fields of the spec. Do not add runtime parsers.
3. Add shared test cases for search, filters and sort. Keep them outside the production exports. The local filter tests and the API integration tests use them.
4. Add the library query function. It searches, filters, sorts with the fixed status rank and puts missing values last, and returns one page with `total` and `pages`.

### 1.3 API (`apps/api/src/library`)

1. Add the query DTOs with class-validator and class-transformer:
   - Repeated `status`, `excludeStatus`, `genre` and `excludeGenre` become arrays. Ignore duplicate values.
   - Validate the enums, the bounds of the spec and `q` up to 200 characters.
   - Reject unknown parameters with `VALIDATION_ERROR`.
   - The count DTO accepts only `category`, `q` and the filters.
2. Use one SQL filter for the page and count routes. Read each response in one RepeatableRead transaction.
   - Select active shared entries for the owner and category. Join catalog snapshots for linked entries. Apply filters in PostgreSQL.
   - Count matches before pagination. Use the shared page bounds and status order. Use numeric ICU collations for English and Russian titles. Resolve ties by entry ID.
   - Read only the requested page of documents. Read category counts and genre keys separately. Never return internal IDs.
3. Add the two routes to `PublicLibraryController` with Swagger documentation. The page route returns `PublicEntry[]` without IDs. The count route skips sorting, pagination, serialization and genre collection.
4. Apply the shared limit of 180 requests each minute to the list, page, count and legacy routes.
5. Measure the page and count queries with 10,000 entries for one owner. Add an index only if the measurement shows a need.

### 1.4 Shared UI (`packages/library`)

1. Let `LibraryBrowser` use a server data source as an alternative to local entries. The server data source supplies the page entries, `total`, `pages`, `genres`, `counts`, a loading state, an error and a `countFor` function that can wait for a result.
2. Keep the local data source for the extension, the website owner library and the stories. The extension does not change.
3. Keep the URL rules of LIB-06. Remove an unknown genre from the URL only after the current category returns its genres.
4. On mobile, start at page one. Request the next page only at the end of the list. Append results until the query, the filters, the sort or the category changes.
5. In `LibraryFilterPanel`, show a loading placeholder in the apply button while the count is not known.
6. Sort statuses by the fixed rank in the local sort.

### 1.5 Website (`apps/web/src/public-library`)

1. Replace `use-public-library.ts` with a page query and a count query. The page query key contains the username, the category, the route parameters, the locale and the effective page size. Keep the previous data while the next page loads.
2. Wait 300 ms after the last search change. Debounce the count query while the filter panel is open. Cancel a count request when the draft changes.
3. Take the category counts for `FullPage` from `counts` of the page response. `website-content.tsx` does not count the entries itself.
4. Remove the use of `GET /public/libraries/{username}`. Then remove the route, its DTOs and its tests from the API.

### 1.6 Verification

- **Integration tests (PostgreSQL 17):** the shared cases, visibility, hidden and deleted entries, comments that do not match, `%` and `_` as literal text, each sort key in both directions with missing values and ties, `en` and `ru` title order, page clamping, `counts`, `genres`, the count route, unknown parameters and the rate limit.
- **Unit tests:** the moved filter and sort code with the shared cases, the fixed status order, the server data source of `LibraryBrowser` and the debounced count.
- **Browser tests:** a public library with search, filters, sort, pagination, page size, a category switch, an unknown genre in the URL and the mobile list.

## Phase 2: Local-first website owner library

[Local storage](../local-storage.md) specifies this phase. These steps do not repeat its rules.

### 2.1 Shared package

1. Create `packages/local-library`. Move the database, replication, recovery and diagnostics code from `apps/extension/src/library` to it. Keep the platform parts in the applications.
2. Give the package a transport interface. The extension uses the [worker bridge](../local-storage.md#worker-bridge). The website uses the session cookies and the `X-Filecab-Owner` header ([Website transport](../local-storage.md#website-transport)).
3. Update the package boundary rules for `pnpm check:boundaries`.

### 2.2 Website

1. Replace `OnlineLibrary`, `onlineWorkspaceRepository`, `pending-changes.ts` and `patch-snapshot.ts` with the local repository. Register all local rows in `WorkspaceProvider`.
2. On the first start, read `GET /library`. Write the entries and the revision to the local database in one operation. Start the replication pull from a checkpoint at that revision. Show the skeleton cards while the read runs. Later starts show the local data at once and pull only the changes.
3. Implement [Website session](../local-storage.md#website-session), [Website sign-out](../local-storage.md#website-sign-out), [Website tabs](../local-storage.md#website-tabs) and [Website storage fallback](../local-storage.md#website-storage-fallback).
4. Remove the `['library', ownerId]` query and its mutations. Keep `clearAccountCache` for the other private queries.
5. Settings shows the replication state of the website library, as in the extension.

### 2.3 Specs

1. [Website transport](../local-storage.md#website-transport) already lists the snapshot request. If [Local storage](../local-storage.md) does not say it yet, state that the first pull starts at the revision of the `GET /library` snapshot.
2. Remove roadmap item 1 and close the related known gaps.

### 2.4 Verification

- **Unit tests:** the transport of each platform, the session lock, the sign-out sequence, the tab events and the memory fallback.
- **Replication tests:** the website and the extension with the same account, changes on each side, a rejected change and the account switch.
- **Browser tests:** the first load, a reload without a full download, an offline edit, delete and Undo, sign-out and the account switch. Update the `/library` route mocks in `tests/e2e/website.spec.ts`.

## Checks for each phase

Run `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm check:boundaries`, `pnpm test:integration` and `pnpm test:e2e`. Report the results in the pull request. Update the [known gaps](../roadmap.md#known-gaps) at the end of each phase.
