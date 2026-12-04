# Roadmap

Known gaps, release readiness and optional ideas. Requirements are in the
[feature specs](index.md). This file contains no rules.

## Known gaps

Delivered features have these open items. Do not describe them as working.

| Area                                                              | Open item                                                                                                                                                               |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [MODEL-08](functionality.md#3-domain-identity-and-validation)     | Category conflict review                                                                                                                                                |
| [PAGE-03](functionality.md#4-page-extraction-and-matching)        | Live checks of Kinopoisk, hd.kinopoisk, jut.su, Crunchyroll and a kino.mail.ru series page. The `kino.mail.ru` rule is broken.                                          |
| [LIB-07](functionality.md#6-library-browsing)                     | Bulk deletion (optional)                                                                                                                                                |
| [API-06](functionality.md#9-backend-and-shared-contracts)         | Structured verification errors                                                                                                                                          |
| [LANG-03–05](functionality.md#10-english-and-russian)             | Metadata localization is partial                                                                                                                                        |
| [Genres](catalog-spec.md#genres)                                  | The Russian labels of `adult`, `cgdct` and `food` use the English text. An extension build before the snapshot genre key migration cannot read entries with genre keys. |
| [UX-01](functionality.md#11-platform-privacy-and-usability)       | Keyboard, focus and zoom tests cover only the shell                                                                                                                     |
| [Mobile layout](library-ui.md#mobile-layout)                      | Your data shows the desktop cards, not the list rows of the Settings mockup.                                                                                            |
| [Schemas and recovery](extension-storage.md#schemas-and-recovery) | No automated test for the version 1 upgrade of the issue and merge journal schemas                                                                                      |
| [Backup and restore](extension-storage.md#backup-and-restore)     | No browser test for the device restore                                                                                                                                  |
| [Genres](catalog-spec.md#genres)                                  | No genre refresh adapter                                                                                                                                                |
| [Smotret Anime](integration-smotret-anime-spec.md)                | The provider supplies no genre filter and no original-title language                                                                                                    |
| [Kinopoisk Dev](integration-kinopoisk-spec.md)                    | Production access of the account is not confirmed. The genre filter is disabled. No episode totals.                                                                     |
| [Shikimori](integration-shikimori-spec.md)                        | Tested only with a mocked provider. Not checked against the live API.                                                                                                   |
| [Extension replication](replication.md)                           | Sync needs an open library surface. History is kept without a time limit.                                                                                               |
| Tests                                                             | Recheck: the full-stack replication test showed "Undo failed" after a server delete. `extension-auth.spec.ts` "link confirmation starts replication" failed.            |
| CI                                                                | `.github/workflows` has no workflow                                                                                                                                     |

## Release readiness

Do these checks before a release. Use the [acceptance scenarios](functionality.md#12-release-acceptance)
and the Verification section of each feature spec.

- [ ] Verify all required features.
- [ ] Run unit, integration and browser tests.
- [ ] Test offline behavior, account isolation and recovery.
- [ ] Verify security, accessibility and responsive layouts.
- [ ] Test database migrations, backup and restore.
- [ ] Verify provider integrations with live checks.

## Ideas

Optional ideas. They are not in the release scope.

| Priority | Idea                                          | Boundary                                                        |
| -------- | --------------------------------------------- | --------------------------------------------------------------- |
| High     | Import merge with per-field preview           | Keep atomic replacement as a separate action                    |
| High     | Better viewing-link presentation              | An entry has at most one link                                   |
| High     | Popup draft recovery                          | Show drafts separately from saved entries                       |
| Medium   | Settings backup                               | Extend the versioned format with non-sensitive preferences      |
| Medium   | More parser hosts                             | Hosts beyond the PAGE-03 set                                    |
| Medium   | Season and edition relations, rewatch history | Define identity and progress units before automation            |
| Medium   | Manual metadata refresh UI                    | Caching and freshness belong to Catalog                         |
| Medium   | Duplicate-review tool                         | Suggest manual or ambiguous matches. Never merge automatically. |
| Low      | `/` search focus and other keyboard shortcuts | Keep text-input behavior                                        |
| Low      | Release schedules and episode notifications   | Needs a separate permission and scheduling design               |
| Low      | Tags                                          | Add after core reliability                                      |
