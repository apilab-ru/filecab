# Roadmap

The [feature specifications](index.md) define the requirements.

## Planned architecture

The next implementation step covers these three changes.

1. **[Local-first website library](local-storage.md#platforms).** Share the local storage and replication code with the extension. Save changes locally. Merge guest data at sign-in. Lock the library when the session expires. Delete the local database on manual sign-out or a confirmed account switch. Notify other tabs. Use memory storage when persistent storage is unavailable.
2. **[Public library pagination and filters](library-api.md#public-library-pages).** Apply search, filters and sorting on the server. Use the existing URL parameters. Request one page at a time and a separate count for draft filters. Apply the shared limit of 180 requests per minute.
3. **[Status order](domain-contract.md#library-queries).** Use the same order in the editor, the dropdown, local results and public results in both languages. The ascending order is Planned, Watching, Watched, Dropped, Hidden. Keep entries without a status last in both directions.

## Known gaps

| Area                                                                    | Open item                                                                                                                                          |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Category conflicts](functionality.md#3-domain-identity-and-validation) | The client detects a category conflict for a saved catalog item and blocks selection. The user cannot resolve the conflict.                        |
| [Verification errors](functionality.md#9-backend-and-shared-contracts)  | API-06 does not identify the verification operation. Identify the operation and its error responses, or remove the obsolete reference from API-06. |
| [Mobile Settings](library-ui.md#mobile-layout)                          | The mobile layout groups the settings. Compare the cards under Your data with the list rows in the Settings mockup.                                |
| [Kinopoisk Dev](integration-kinopoisk-spec.md#genres)                   | Genre filtering stays disabled until the internal genre mappings are verified.                                                                     |

## Release verification

Use the [acceptance scenarios](functionality.md#12-release-acceptance) and the verification steps in each feature specification.

- [ ] Verify the required features. Run the unit, integration and browser tests.
- [ ] Check offline operation, account isolation, recovery and security.
- [ ] Test database migrations, backup and restore.
- [ ] Run the [replication test](../tests/replication/extension.test.ts) again. After the server accepts a deletion, verify that Undo restores the entry with the same ID, creation time and comment.
- [ ] Check [English and Russian metadata](functionality.md#10-english-and-russian). Switch languages online and offline. Check title and description fallback. Verify that a refresh preserves translations in the other language.
- [ ] Check [accessibility](functionality.md#11-platform-privacy-and-usability) and responsive layouts. Complete an edit with the keyboard at 200% zoom. Check focus after each dialog closes.
- [ ] Verify provider integrations with live checks. Confirm production access for [Kinopoisk Dev](integration-kinopoisk-spec.md).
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
