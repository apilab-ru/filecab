# Product requirements

Release behavior for the extension and the website. All requirements are mandatory
unless marked optional. Stable IDs connect requirements to the
[acceptance scenarios](#12-release-acceptance) and the
[known gaps](roadmap.md#known-gaps).

## 1. Scope

- A Chrome Manifest V3 extension with a toolbar popup, a full-page library and settings.
- A standalone website with catalog search, add, edit, delete, filters and backup. It uses the same domain rules as the extension.
- Anime, films and TV series.
- English and Russian interfaces, with localized catalog metadata when available.
- A local-first owner library in the extension and on the website. Offline persistence in the extension. Server pagination and filters on the public pages.
- Catalog entries and manual entries. A manual entry does not need a catalog match.
- Current-format JSON backup and restore. Migration of old data is not in scope.

These capabilities are also required. Other specs define them:

| Capability                          | Spec                                                                    |
| ----------------------------------- | ----------------------------------------------------------------------- |
| Google accounts and sessions        | [Accounts and sessions](auth.md)                                        |
| Local library and replication       | [Replication server](replication.md), [Local storage](local-storage.md) |
| Public library by username          | [Library API](library-api.md#public-library)                            |
| List of public libraries            | [Public libraries page](library-ui.md#public-libraries-page)            |
| Server-managed parser configuration | [Backend](backend.md#server-managed-parser-configuration)               |
| Catalog and metadata cache          | [Catalog](catalog-spec.md)                                              |
| External list synchronization       | [External list sync](user-list-sync-spec.md)                            |
| Library import from CSV             | [Library import](library-import.md)                                     |
| Quick marking on the website        | [Quick marking](quick-marking.md)                                       |

A guest can use a local library without an account. Both clients merge an unbound
guest library into the account at sign-in. The extension offers Switch library or
Merge data for a different account. On the website, follow DATA-08.

Optional ideas are in the [Roadmap](roadmap.md#optional-ideas). They are not in the release scope.

## 2. Surfaces and navigation

[Library UI](library-ui.md) defines the full-page layout, Settings and the popup routes.

**NAV-01.** The popup has Page and Search, and an external link that opens the full page in a new tab. The popup has no Settings. The popup starts on Page. If the user selects text on a readable page before the user opens the popup, the popup starts on Search with that text. Search must work when page parsing fails. The popup header always shows the [account state](library-ui.md#popup-account).

**NAV-02.** The full page and the website have Library and Catalog routes for anime, films and TV. The extension full page starts on Library. Unknown and legacy paths go to the Anime Library. Popup routes follow [Popup routes](library-ui.md#popup-routes). The website also has the quick marking routes `/mark/{category}` for anime, films and TV. The extension has no quick marking routes. [Quick marking](quick-marking.md#entry-points) owns the route behavior.

**NAV-03.** The website supports the core library operations without extension APIs. Only the extension reads the active tab. The website adds titles from the catalog and from imports. Only the popup offers manual entry.

**NAV-04.** Explain unavailable tabs, restricted URLs and parser failures. Offer Retry or manual entry. The Search tab stays available. Never show these failures as an empty search result.

**NAV-05.** Navigation does not close an open editor and does not ask about unsaved changes. Cancel and Escape close the editor and discard its changes without a prompt. Reload and close do not warn. Do not promise popup draft recovery.

**NAV-06.** The website root `/` shows the [home page](library-ui.md#website-home-page) to all visitors, also when they are signed in. The home page links to the Chrome Web Store, the web library and the public libraries page `/public-libs`.

**NAV-07.** The website sidebar has Home, Library, Catalog, Mark watched, Users and Settings. Home opens `/`. Mark watched opens `/mark/{category}` and is current on all quick marking screens. A guest also sees Mark watched. Users opens the [public libraries page](library-ui.md#public-libraries-page) `/public-libs`. Users is current on that page and on a public library. The extension full page has Library, Catalog and Settings. In the [mobile layout](library-ui.md#mobile-layout), the website tab bar has Library, Catalog, Mark and Settings. Mark uses the icon of Mark watched. The tab bar of the extension full page has Library, Catalog and Settings.

**NAV-08.** The website and the extension [share a sign-in](auth.md#shared-sign-in) automatically, in both directions, without a second Google login. Sharing occurs only when one surface has a session and the other surface has no session. When both surfaces have a session, or when the library of the surface without a session belongs to another account, nothing changes. A manual sign-out on a surface blocks automatic sharing to it until the user signs in there.

## 3. Domain, identity and validation

### 3.1 Categories and statuses

Category is `anime`, `films` or `tv`. Catalog format is separate. For example, an anime
can have format `movie`, `tv`, `special`, `ova`, `ona` or `music` and stay in the anime category.

| Stored status | English  | Russian  |
| ------------- | -------- | -------- |
| `planned`     | Planned  | В планах |
| `process`     | Watching | Смотрю   |
| `complete`    | Watched  | Смотрел  |
| `drop`        | Dropped  | Брошено  |
| `hide`        | Hidden   | Скрыто   |
| `null`        | None     | Нет      |

**MODEL-01.** CRUD uses the immutable `entryId`. Matching uses a separate internal `catalogId` and provider references `{ source, id }`. Many source pages can identify one item. A later catalog association keeps the UUID of a manual entry.

**MODEL-02.** Keep provider sources and string IDs separate. Keep prefixes and leading zeros, for example IMDb `tt1234567`. IMDb, TMDB, MAL, Shikimori, Kinopoisk and internal IDs are not interchangeable.

**MODEL-03.** An entry keeps category, user title, at most one viewing link, status, rating, progress, comment, added and modified times, references and a snapshot. The snapshot has titles, descriptions with their sources, a global poster link, a poster link that works in Russia, year, genre keys, format and an optional episode total. See [Titles and descriptions](domain-contract.md#titles-and-descriptions) and [Posters](domain-contract.md#posters).

**MODEL-04.** A manual entry requires a category and a nonblank user title. A catalog entry needs a fallback title for display. Missing titles, descriptions, posters, genres, years and totals must display safely.

**MODEL-05.** Rating is an integer 0–10. Rating 0 means unrated, with a Clear action. Progress is a nonnegative safe integer or null. Null means unknown progress and differs from 0. See [Episode progress](domain-contract.md#episode-progress). Progress above a known total is valid. Do not warn and do not truncate it. An unknown or zero total means unknown.

**MODEL-06.** Keep the exact validated user title and comment. Trimming for the blank check must not change them. Refresh, locale changes and provider failures never overwrite user fields.

**MODEL-07.** Use UTC ISO timestamps. A semantic edit changes `updatedAt` and keeps `createdAt`. No-ops, locale changes and display refreshes change neither. Backups require valid timestamps. Do not infer them.

**MODEL-08.** Adding the same catalog item again opens the existing entry. Equal manual titles do not merge. A category disagreement on one catalog identity needs explicit resolution. Do not duplicate silently or change the category.

## 4. Page extraction and matching

**PAGE-01.** After a user action, read only the selected active HTTP or HTTPS tab. Exclude restricted pages and `mail.yandex.ru`. Check parsed host names, never URL substrings.

**PAGE-02.** Select site rules by the normalized host name without a leading `www.`. Return a typed title and optional category, references and episode data. A generic `{ id, idField }` does not establish internal identity.

**PAGE-03.** The supported hosts and their rules are in [page-rules.json](../packages/contracts/src/domain/page-rules.json). Add a host only after live checks of representative pages. A search-only rule gives a search seed. A save from that page has no link.

**PAGE-04.** An unknown or broken rule falls back to a heading or the document title. The user can correct the title and category, search the catalog or save manually. Without category evidence, require a category selection. Do not assume films. A catalog outage never blocks manual creation.

**MATCH-01.** Prefer catalog or provider identity, then conservatively normalized saved URLs. Case-insensitive title candidates need confirmation. A substring never proves identity. Conflicting identifiers give a conflict. The first match does not win.

**MATCH-02.** Search mode never uses the active URL for matching or saving. A saved result shows its stored metadata and an Edit action.

**MATCH-03.** A later catalog association keeps the UUID, user fields, sources and added date. If the item is already saved, preview both entries and the kept fields before an explicit merge.

## 5. Catalog search, editing and saving

**SEARCH-01.** Support category and text search on all surfaces with a 500 ms debounce. Reset the page when the query, category or locale changes. A blank search needs an advertised browse capability. Keep non-sensitive website filters in URL parameters.

**SEARCH-02.** Show loading, results, empty, offline and service error states separately. Retry keeps the query and the editor. An old response cannot replace newer results.

**SEARCH-03.** Selecting a new result prepares an unsaved editor. It sets a missing status to `planned` and keeps the user title empty. Persist only after Save or an explicit Add. In the popup, the editor opens only after a click on a result. It never opens by itself.

**SEARCH-04.** Full-page and website Add persist the entry. A saved result shows status, progress, rating and Edit instead of Add.

**EDIT-01.** Show status, a clearable rating, comment and episode progress. Rating and progress work the same in the popup, the full page and the website. Localize unknown totals. Hidden controls and status changes keep values. Reaching the total never marks the entry as watched, because the total of a series that is not complete can change. A progress change to a value above 0 on an entry with no status or the `planned` status sets the status to `process` (Watching), on a card and in the editor. Other statuses stay.

**EDIT-02.** Enable Save only for a valid new or changed entry. Keep popup Save at the bottom without covering content. Block duplicate submissions. Clear the dirty state only after confirmed persistence. An error keeps the input and offers Retry.

**EDIT-03.** Only three operations add the viewing link: a save from the popup Page tab, a click on a saved card in the popup Page tab and an import. A Page tab save always adds the page URL to a new entry or to an existing entry. It replaces a different link of that entry. The Page tab editor does not show the page URL. A search save and a manual entry have no link. The editor shows the link as read-only and offers only Remove. Accept only HTTP and HTTPS links. Never run a URL as code.

**EDIT-04.** If the page URL already belongs to an entry, the Page tab shows that entry first with a link mark. It does not open the editor by itself. A click on the card opens the editor. The Page tab never opens the editor by itself. A referenced record or a search result opens the editor after a click on its card. See [MATCH-01](#4-page-extraction-and-matching). If the user saves the page URL to a different entry from the Page tab, or clicks the card of a different saved entry there, the link moves to that entry. Before Save, the editor shows the title of the entry that loses the link. The save removes the link from that entry and adds it to the saved entry in one operation.

## 6. Library browsing

**LIB-01.** For the selected category, filter, then sort stably, then paginate. Cards show title, poster fallback, known year, episodes, status, rating, progress, the viewing link, genres and description. If the description is missing, show the comment, then a localized empty text. Keep notes visually different.

**LIB-02.** Library search is case-insensitive. It covers the user title, the original and localized titles and the comment. It does not cover descriptions. The public library search does not cover comments, because the public projection excludes them. Both clients filter the local library offline. The server filters public libraries.

**LIB-03.** Provide text, status, rating, genre and year filters. Use OR inside positive statuses. Rating and year are ranges with inclusive bounds. A bound excludes entries without a rating or a year. Use AND for positive genres, exclusions and different fields. A status or a genre is included, excluded or not used. An empty group has no effect. A click on a genre applies a filter. A feature spec can add a filter. It names the matching rule. See [Feature additions](library-ui.md#feature-additions).

**LIB-04.** Hide hidden entries and their counts by default. An included status replaces the default hidden exclusion. An excluded status does not. Provide an accessible Hidden filter in the owner library. Public results always exclude hidden entries.

**LIB-05.** Sort by added date, modified date, displayed title, year, rating or status, in each direction. There is no sort by episode count. The default is added date, descending. The page size follows the result region, see [Page size](library-ui.md#page-size). Title order follows the locale. Status order does not depend on the locale. It is the order of the status chips and the status dropdown: Planned, Watching, Watched, Dropped, Hidden. Unknown values, such as no status, sort last in both directions. Ties use the entry ID. Totals count all matches, not only the page.

**LIB-06.** Keep the search text, filters, sort, page and page size of the Library and Catalog screens in URL parameters. Omit default values. Ignore a parameter with a value that is not valid. A change of query, filter, sort, category or size resets to page one.

A change of mode or category in the full page keeps the layout, the page size and the filters that the next screen supports. It never keeps the sort, the order or the page. The next screen shows the first page in the default order.

| Change              | Kept filters                                                       |
| ------------------- | ------------------------------------------------------------------ |
| Library to Library  | Search, statuses, rating, year and the genres of the next category |
| Library and Catalog | Search                                                             |
| Catalog to Catalog  | Search, year, format and type                                      |

The next screen removes an unsupported filter from the URL. The library removes a genre when no title of the category has it. The catalog removes a filter that the provider does not support for the current search, and a format or type value that the category does not have. The year range of the library and the year of the catalog are different filters. A deletion clamps the page. Show Previous, Next and Last only when the pagination data supports them. In the mobile layout, the library loads the next entries when the owner scrolls to the end, instead of pages.

**LIB-07.** Delete by entry UUID with a 10-second Undo. Undo restores the data and timestamps. Cancel or failure affects no other entries. Bulk deletion is optional.

## 7. Persistence, offline behavior and concurrency

**DATA-01.** Store extension data and settings in an MV3-compatible adapter. Workers must not use `window.localStorage`. The extension and the website keep the owner library in RxDB, as specified in [Local storage](local-storage.md). The public pages keep no persistent library.

**DATA-02.** Acknowledge a save after a durable RxDB write. With the website memory storage fallback, acknowledge a save after the memory write and show the fallback notice. Store monotonic revisions and millisecond update times. Notify the other surfaces that share the database.

**DATA-03.** Serialize writes or use revisions. Concurrent edits of different entries both survive. A conflict on one entry offers a reload or a deliberate overwrite preview. A stale backup preview must stop or ask for confirmation again.

**DATA-04.** Create empty storage only when storage is missing. A failed or damaged read keeps the bytes and shows the load failure state with Refresh. Never overwrite it with an empty library. Storage schema rules are in [Local storage](local-storage.md#schemas-and-recovery).

**DATA-05.** Offline extension workflows support browse, search, edit, delete, export, import and manual creation of saved data. On the website, a loaded library supports the same workflows when the network fails. The website has no manual creation. Replication sends the changes when the network returns. Catalog operations show offline. Failed requests never clear entries or metadata.

**DATA-06.** In persistent storage, acknowledged changes survive interface closure and worker suspension or restart. The [website memory fallback](local-storage.md#website-storage-fallback) lasts only for the current page. Cached genres and metadata stay readable after a failed refresh.

**DATA-07.** Every library write is local first, on both platforms. A create, an update, a delete and an Undo show at once. Replication sends them later. A change that the server rejects becomes a recovery issue, as specified in [Rejected intent](local-storage.md#rejected-intent). Catalog search and server jobs wait for the server. Catalog association, merge, import and backup restore run on the local library.

**DATA-08.** On the website, [manual sign-out](local-storage.md#website-sign-out) deletes the local database. Treat a confirmed account switch as manual sign-out. Never merge a bound library into another account. If the session expires, lock the library and keep its data. Notify the other tabs. Resume after the same owner signs in.

## 8. Backup and restore

**BACKUP-01.** Export `backup.json` in the [v1 format](domain-contract.md#backup-format). Include active UUIDs, optional catalog IDs, user fields, the viewing link, snapshots with provenance and timestamps. Exclude tombstones, per-entry `schemaVersion`, server versions, deletion state, credentials, account data and settings.

**BACKUP-02.** Round-trip only the current versioned format. Reject old arrays, grouped `data`, `_filecab` and unsupported versions. Do not convert old data or infer timestamps.

**BACKUP-03.** Validate the shape, categories, enums, types, bounds, dates, HTTP and HTTPS URLs, at most one link for each entry, and entry, catalog and link conflicts. Report errors with their index. Never discard or merge invalid entries silently.

**BACKUP-04.** Before replacement, show counts and conflicts and offer a pre-restore backup. Require confirmation bound to the owner, payload digest and revision. Invalid data cannot replace the library. An empty replacement needs a separate confirmation.

**BACKUP-05.** Replace atomically and publish replication tombstones. Cancel and failure keep the data. Settings and the public username stay separate. An empty file selection does nothing. The API rejects backup bodies over 10 MiB before parsing. Both clients validate and restore locally, including offline.

## 9. Backend and shared contracts

**API-01.** Use versioned shared models and server DTO validation. Catalog search returns `{ page, results, hasMore, total? }`: a one-based page, a boolean continuation and an optional exact count of unique matches. Provider limits are 1–50. Larger UI pages can combine provider pages without misrepresenting them.

**API-02.** Without an exact total, use Previous and Next from actual continuation. Do not show Last or page counts. `hasMore` describes deliverable normalized results after deduplication. Report uncertain continuation explicitly.

**API-03.** Enforce separate film and TV constraints. Disable and explain unsupported catalog filters and sorts. Personal statuses are not provider filters.

**API-04.** Keep internal catalog detail lookup separate from provider-reference resolution, in routes or typed parameters.

**API-05.** Upsert provider references into stable internal identities across categories and locales. Refresh catalog metadata without erasing known values or overwriting user fields.

**API-06.** Return structured validation and service errors for catalog, genres, backup and verification. Support nullable metadata. Keep transport failure, malformed response and empty result separate.

**API-07.** Support current versioned endpoints only. Do not keep legacy routes. Account sync uses the [backend replication contract](replication.md).

## 10. English and Russian

**LANG-01.** Select the first supported browser base language. Fall back to English. Store an explicit selection and do not let the browser language override it later. Update open surfaces without losing drafts. Interface preferences are not replicated with the library. See [Interface preferences](conventions.md#interface-preferences).

**LANG-02.** Translate owned labels, accessible names, validation, messages, dialogs, notifications and extension metadata into English and Russian. Keep domain keys stable. Missing owned text falls back to English. Never show raw provider failures. Localize plurals, dates and numbers.

**LANG-03.** Use the requested locale for titles, descriptions and genres.

| Field       | Fallback order                                       |
| ----------- | ---------------------------------------------------- |
| Title       | See the title order below                            |
| Description | The other locale, card comment, localized empty text |
| Genre       | Another label, stable key                            |

The title order for each locale. A title key with a script, for example `ja-Latn`, is a Latin title when the script is `Latn`.

| Locale | Title order                                                                                                      |
| ------ | ---------------------------------------------------------------------------------------------------------------- |
| `en`   | `en`, a regional variant of `en`, a key with the `Latn` script, a title with only Latin letters, the first title |
| `ru`   | `ru`, a regional variant of `ru`, `en`, a key with the `Latn` script, the first title                            |

If the snapshot has no title, show a localized "unavailable" label.

An entry with a catalog link shows the catalog title in the requested locale. Its user title shows only when the snapshot has no title. An entry without a catalog link shows its user title first, then the snapshot title.

**LANG-04.** Catalog search and details require `locale: en | ru`. The genre list has no locale. It returns Russian and English labels. Reject a missing or unsupported value. Return the requested locale. Machine translation is optional.

**LANG-05.** Keep several translations or locale-keyed projections under stable media and genre IDs. A Russian refresh must not overwrite English. Snapshot titles and descriptions are language maps. Titles have no provenance. Each description language has a [source](domain-contract.md#description-sources). Snapshots keep provenance for scores and references. Snapshots keep only genre keys. Genre labels are `{ ru, en }` without provenance in the genre list. An unknown language is not the current UI locale.

**LANG-06.** Send query text unchanged. Cross-language remote search is not guaranteed. Local search reads all available translations. A locale switch keeps identities, user fields, timestamps, sources and filter keys. Offline fallbacks never erase data.

## 11. Platform, privacy and usability

**PLAT-01.** Use Manifest V3 and only the permissions that implemented workflows need. Consider `activeTab`, `scripting` and `storage`. Remove bookmarks access. List backend origins explicitly. Do not add broad host access for on-demand parsing.

**PLAT-02.** Extract only after a user action. Do not add persistent page behavior, history collection or full-page transmission. Send only the query, locale and references that the operation needs. Sending URLs or comments needs a disclosed operation.

**PLAT-03.** Treat provider, page and import text as untrusted. Render it safely. Sanitize supported rich content. Validate link schemes. Never evaluate content or rules as code.

**PLAT-04.** A signed-in user can delete the account and all its data from Settings after a confirmation. Both clients clear the matching device library. Delete all data includes manual sign-out on the website. See [Account deletion](auth.md#account-deletion) and [Account deletion settings](library-ui.md#account-deletion-settings).

**UX-01.** Support keyboard operation, visible focus, semantic labels, error and result announcements and 200% zoom on all surfaces and dialogs. Keep context during loading and errors. Handle poster failures and give suitable alt text. When a poster link fails, try the other poster link one time, then show the poster fallback. See [Client selection](catalog-posters.md#client-selection).

## 12. Release acceptance

Each scenario must pass in the extension. Scenarios that apply to the website must also
pass on the website. Page extraction needs extension checks. Provider integrations need
contract or fixture checks, and live checks when available.

| ID   | Scenario and expected result                                                                                                                                                                                                                              | Requirements               |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| AC01 | Open a supported page. Extract an editable title, category and provider references. A parser failure offers the generic fallback.                                                                                                                         | PAGE-01–04                 |
| AC02 | On an unknown host or offline, create a manual entry. Open it again with all user fields unchanged.                                                                                                                                                       | MODEL-04, PAGE-04, DATA-05 |
| AC03 | Catalog identity and URL suggest different entries. Show the conflict. Do not edit or merge silently.                                                                                                                                                     | MATCH-01                   |
| AC04 | Equal numeric IDs from IMDb, TMDB, Kinopoisk and internal sources do not identify or delete each other.                                                                                                                                                   | MODEL-01–02                |
| AC05 | Add from the popup, the full-page library and the website. Adding the same catalog item again opens the one existing entry.                                                                                                                               | MODEL-08, SEARCH-03–04     |
| AC06 | A failed save keeps the changed values and Retry. A successful edit changes only the modified date.                                                                                                                                                       | MODEL-07, EDIT-02          |
| AC07 | Change the status or locale with an unsaved editor. Rating, progress, comment and dirty state stay.                                                                                                                                                       | EDIT-01, LANG-01           |
| AC08 | Invalid ratings and noninteger or negative progress are blocked. Progress above the total is saved without a warning or truncation. Rating clears to 0. Reaching the total does not change the status. Null progress stays null and shows an empty field. | MODEL-05, EDIT-01          |
| AC09 | Remove a link in the editor. Save keeps the entry without a link. A popup Page tab save adds or replaces the page link and removes it from another entry. Other edits cannot add a link.                                                                  | EDIT-03, EDIT-04           |
| AC10 | Search titles and comments in all available languages. Descriptions do not match. Check the OR, AND and exclusion rules and the hidden default.                                                                                                           | LIB-02–04                  |
| AC11 | Change filters, sort and page size, delete the last item on a page, reopen and switch categories. Pagination and preferences stay valid.                                                                                                                  | LIB-05–06                  |
| AC12 | Delete and Undo within 10 seconds restores exactly the selected record.                                                                                                                                                                                   | LIB-07                     |
| AC13 | A backup round-trip keeps manual and catalog entries, user fields, links, metadata, provenance and timestamps.                                                                                                                                            | BACKUP-01–03               |
| AC14 | Malformed JSON, a wrong schema, conflicting identities or an oversized file leave the library unchanged with actionable errors.                                                                                                                           | BACKUP-03–05               |
| AC15 | Cancel replacement or simulate a persistence failure. The library stays. An empty entries array needs explicit confirmation.                                                                                                                              | BACKUP-04–05               |
| AC16 | Two interfaces edit different entries. Both persist. A same-entry conflict and a stale import need deliberate resolution.                                                                                                                                 | DATA-03                    |
| AC17 | A storage read fails. Recovery state appears. An empty store does not overwrite existing bytes.                                                                                                                                                           | DATA-04                    |
| AC18 | Restore a backup and restart the MV3 worker. Acknowledged data stays without duplicates.                                                                                                                                                                  | BACKUP-05, DATA-06         |
| AC19 | A search returns no total. Next works from `hasMore`. Last and the page count are absent. TV results obey TV filtering.                                                                                                                                   | API-01–03                  |
| AC20 | A search fails or an older response arrives late. The error is different from an empty result. The newest query keeps control.                                                                                                                            | SEARCH-02, API-06          |
| AC21 | New browser languages select Russian or English correctly. An explicit selection persists. Plurals for 1, 2, 5, 11 and 21 are correct.                                                                                                                    | LANG-01–02                 |
| AC22 | Switch between English and Russian for the same title online and offline. Identity and user data stay. Field fallback and provenance stay true.                                                                                                           | LANG-03–06                 |
| AC23 | Restore nullable metadata and separate provider sources. Reject missing or invalid timestamps and old backup formats without library changes.                                                                                                             | MODEL-02–07, BACKUP-02–03  |
| AC24 | On the website without extension APIs, search, add, edit, delete, export and import work for a guest and an account. After the library loads, cut the network: edits stay and sync when it returns.                                                       | NAV-03, DATA-01, DATA-05   |
| AC25 | Keyboard-only editing, 200% zoom, poster failure and malicious imported text do not block core workflows or run content.                                                                                                                                  | PLAT-03, UX-01             |
| AC26 | On the website, slow the API. Add, edit, delete and Undo show at once. Two quick changes of one entry both persist in order. A rejected change shows as a recovery issue.                                                                                 | DATA-07, EDIT-02, LIB-07   |
| AC27 | Sign out on the website with a pending change. Confirm. The local database is gone and an empty guest library shows. A guest entry added before sign-in merges into the account.                                                                          | DATA-01, DATA-07           |
| AC28 | On a public library, filter, sort and page. The server returns the matches, the totals and the counts. Compare the results with local filtering of the same public data.                                                                                  | LIB-01–06                  |
| AC29 | Let the website session expire with pending changes. Both tabs hide private data. Sign in again as the same owner. The pending changes sync.                                                                                                              | DATA-05, DATA-08           |
| AC30 | Switch accounts on the website. Cancel first and verify that the old data stays. Confirm the switch. Only the new account library opens. No old data reaches the new account.                                                                             | DATA-08                    |
| AC31 | Suspend a second tab. Sign out in the first tab. Resume the second tab. It shows Sign in again and cannot write to the new library.                                                                                                                       | DATA-08                    |
| AC32 | Use website memory storage without Web Locks. Add a guest title. Sign in. The title reaches the account.                                                                                                                                                  | DATA-02, DATA-06           |

Incomplete core requirements must not be described as working features. Record provider
exclusions before release.
