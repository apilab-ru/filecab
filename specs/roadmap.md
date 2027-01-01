# Roadmap

The [feature specifications](index.md) define the requirements.

## Planned architecture

1. **[Legacy public library route](library-api.md#public-library-pages).** The website reads public libraries with the page and count routes. Remove `GET /public/libraries/{username}` after that website release.
2. **[TMDB](integration-tmdb-spec.md), [catalog posters](catalog-posters.md) and [local search](catalog-spec.md#local-search).** TMDB imports films and TV, the poster worker finds Russia links and search reads the local catalog. See the [catalog import plan](plans/catalog-import.md).
3. **[Quick marking](quick-marking.md).** The website marks watched titles from ranked queues, with private decisions and the Shikimori, TMDB and Kinopoisk vote data. See the [implementation plan](plans/quick-marking-implementation.md).

## Known gaps

| Area                                                                           | Open item                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Category conflicts](functionality.md#3-domain-identity-and-validation)        | The client detects a category conflict for a saved catalog item and blocks selection. The user cannot resolve the conflict.                                                                                                                                    |
| [Verification errors](functionality.md#9-backend-and-shared-contracts)         | API-06 does not identify the verification operation. Identify the operation and its error responses, or remove the obsolete reference from API-06.                                                                                                             |
| [Mobile Settings](library-ui.md#mobile-layout)                                 | The mobile layout groups the settings. Compare the cards under Your data with the list rows in the Settings mockup.                                                                                                                                            |
| [Kinopoisk Dev](integration-kinopoisk-spec.md#genres)                          | Genre filtering stays disabled until the internal genre mappings are verified.                                                                                                                                                                                 |
| [Website sign-out](local-storage.md#website-sign-out)                          | Sign-out and an account switch do not check for pending changes and do not ask for confirmation. An interrupted action does not ask to resume or cancel.                                                                                                       |
| [Website storage fallback](local-storage.md#website-storage-fallback)          | Without IndexedDB or Web Locks, the website library shows the load failure state. It does not use memory storage.                                                                                                                                              |
| [Rejected intent](local-storage.md#rejected-intent)                            | The website lists rejected edits in Settings with Reapply and Dismiss. It does not have the resolution dialog of the extension.                                                                                                                                |
| [TMDB storage age](integration-tmdb-spec.md#storage-age)                       | An `upstreamMissing` TMDB record stays in the catalog and cannot get a new read. This does not agree with the 6-month limit of the TMDB terms. The same applies to a stored title that TMDB lists as anime. The owner must decide how to handle these records. |
| [TMDB commercial use](integration-tmdb-spec.md#attribution)                    | The TMDB terms forbid commercial use without a written agreement, also advertising revenue. Check this before a public release.                                                                                                                                |
| [Kinopoisk plan](integration-kinopoisk-spec.md#poster-lookup)                  | The demo plan permits development and home use only. A public production site needs a paid plan.                                                                                                                                                               |
| [Kinopoisk posters](catalog-posters.md#poster-links)                           | The Kinopoisk Dev terms do not license images. A Kinopoisk poster URL needs the permission of the rights holder.                                                                                                                                               |
| [Smotret import](integration-smotret-anime-spec.md#import-job)                 | The Smotret terms forbid mass collection. The owner accepts this risk.                                                                                                                                                                                         |
| [Search fallback](catalog-spec.md#search-fallback)                             | A similar local title stops the fallback, so a title outside the import can stay hidden. The owner postponed a change. The explicit provider search is an assumption.                                                                                          |
| [Wrong anime mark](integration-kinopoisk-spec.md#poster-lookup)                | A film can get a wrong anime mark when only its duplicate anime record has a poster. No job removes the mark, also when TMDB no longer lists the title as anime.                                                                                               |
| [Kinopoisk responses](integration-kinopoisk-spec.md#poster-lookup)             | The text of the day-limit error and the batch response with `externalId` have no live fixture. Check them in the first live run.                                                                                                                               |
| [English descriptions](integration-smotret-anime-spec.md#english-descriptions) | A MyAnimeList ID with more than one Wikidata item gets no English description.                                                                                                                                                                                 |
| [Poster account limit](catalog-posters.md#server-limits)                       | The client sends resolve requests without credentials, so only the IP address limit applies.                                                                                                                                                                   |
| [Catalog import growth](integration-tmdb-spec.md)                              | When the films or the TV series have no more candidates, the other type does not use the remaining share.                                                                                                                                                      |
| [Poster cache](catalog-posters.md)                                             | The browser keeps a poster file for 30 days, so it can show an old poster after a change.                                                                                                                                                                      |
| [Database time zone](backend.md)                                               | Some older jobs mix Prisma dates and SQL `now()`. They need a PostgreSQL session in UTC.                                                                                                                                                                       |
| [Quick marking proposals](quick-marking.md#purpose)                            | Swipe thresholds, ranking weights and API names are proposals. Test them on real devices and with the first production queues.                                                                                                                                 |
| [Quick marking backup](quick-marking.md#lifecycle)                             | Private decisions are not in the backup. This is an assumption of quick marking.                                                                                                                                                                               |

## Release verification

Use the [acceptance scenarios](functionality.md#12-release-acceptance) and the verification steps in each feature specification.

- [ ] Verify the required features. Run the unit, integration and browser tests.
- [ ] Check offline operation, account isolation, recovery and security.
- [ ] Test database migrations, backup and restore.
- [ ] Run the [replication test](../tests/replication/extension.test.ts) again. After the server accepts a deletion, verify that Undo restores the entry with the same ID, creation time and comment.
- [ ] Measure the [public library page and count queries](library-api.md#public-library-pages) with 10,000 entries for one owner. Add an index if the measurement shows a need.
- [ ] Check [English and Russian metadata](functionality.md#10-english-and-russian). Switch languages online and offline. Check title and description fallback. Verify that a refresh preserves translations in the other language.
- [ ] Check [accessibility](functionality.md#11-platform-privacy-and-usability) and responsive layouts. Complete an edit with the keyboard at 200% zoom. Check focus after each dialog closes.
- [ ] Verify provider integrations with live checks. Confirm production access for [Kinopoisk Dev](integration-kinopoisk-spec.md). Confirm the [TMDB](integration-tmdb-spec.md) token, the free disk space for the [poster store](catalog-posters.md#poster-store) and `CREATE EXTENSION` permission on the server database.
- [ ] Install the Chrome Web Store build. Check [shared sign-in](auth.md#shared-sign-in) with live Google consent. Verify the `email` scope and the production extension ID in `EXTENSION_ORIGINS` and `VITE_EXTENSION_ID`.
- [ ] Add automated checks for pull requests. The existing GitHub workflows deploy the API and website.

## Optional ideas

These ideas are outside the release scope.

| Priority | Idea                                          | Boundary                                                   |
| -------- | --------------------------------------------- | ---------------------------------------------------------- |
| Medium   | Settings backup                               | Extend the versioned format with non-sensitive preferences |
| Medium   | More parser hosts                             | Hosts beyond the PAGE-03 set                               |
| Medium   | Season and edition relations, rewatch history | Define identity and progress units before automation       |
| Medium   | Manual metadata refresh UI                    | Caching and freshness belong to Catalog                    |
| Low      | `/` search focus and other keyboard shortcuts | Keep text-input behavior                                   |
| Low      | Release schedules and episode notifications   | Needs a separate permission and scheduling design          |
| Low      | Tags                                          | Add after core reliability                                 |
