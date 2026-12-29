# Implementation plan: quick marking

[Quick marking](../quick-marking.md) owns the behavior. The final mockups are in [screens/quick-marking](../screens/quick-marking/). This file sets the order of the work, the agents, the models and the file ownership.

The [token rules](catalog-import-implementation.md#token-rules), the [agents](catalog-import-implementation.md#agents) and the [review gate](catalog-import-implementation.md#review-gate) of the catalog import plan apply here. Do not repeat them in briefs. Link to them.

## Owner decisions

| ID  | Decision                                                                                                                                                                                                                                                                                                                                                                   |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Support null `progress` first, in a separate wave. Use null, not undefined. Nothing writes null in that wave. The owner then releases the extension.                                                                                                                                                                                                                       |
| D2  | The backend prepares the session items: filters, eligibility, exclusions, adaptive order and the queue position. Only signed-in users can mark. A guest sees the shared sign-in state.                                                                                                                                                                                     |
| D3  | A franchise has no score.                                                                                                                                                                                                                                                                                                                                                  |
| D4  | Implement the spec values when a mockup differs. M10 shows "1 of 40 answered" after two selections. In M04 the "Don't remember" badge ends before the menu button.                                                                                                                                                                                                         |
| D5  | Two pull requests: null progress first, then quick marking. One commit for each wave. Commit messages have no `Co-Authored-By` line and no other attribution.                                                                                                                                                                                                              |
| D6  | Anime entries added from a franchise stay in Rate added and Rate watched. Each entry is rated alone.                                                                                                                                                                                                                                                                       |
| D7  | Answers of 2026-12-28 on the wave 2 specs: the Incomplete franchises filter covers anime franchises and film collections (TMDB `belongs_to_collection`), not TV. A guest on `/mark/{category}` sees a sign-in message with a button. Country and sequels come from TMDB and Shikimori. The one-time passes, the Shikimori job and the queue build show in the admin panel. |

## Why null progress goes first

The local entry schema requires an integer `progress` (`packages/local-library/src/entry.schema.json`). The local storage validates each pulled document. An installed extension rejects a pulled entry with null progress, and its replication stops. So every client must read null before quick marking writes it.

Use null, not undefined. JSON keeps null. JSON drops an undefined field, and the entry schema requires `progress`.

## Models

| Model  | Use in this plan                                                                                                                    |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Opus   | Specs, the shared foundation, the Shikimori job, the queue build, session preparation, private decisions, the session engine, Cards |
| Sonnet | Code that follows an existing pattern: provider fields, adaptive ordering, UI screens, panels, end-to-end tests                     |
| Haiku  | Fixtures, Russian strings, all checks, the Codex review filter                                                                      |

`ui-implementer` uses Sonnet by default. For the Cards agent in wave 6, start it with `model: opus`.

## Commits

| Pull request | Branch                         | Waves  | Merge                                                                       |
| ------------ | ------------------------------ | ------ | --------------------------------------------------------------------------- |
| 1            | `null-progress`, from `master` | 1      | After its review gate. The owner then releases the extension from `master`. |
| 2            | `quick-marking`                | 0, 2–9 | After wave 8. Rebase on `master` after pull request 1 merges.               |

- The two branches do not wait for each other. Wave 0 and wave 2 start in parallel with wave 1.
- Wave 1 runs in a separate worktree of the `null-progress` branch, so the two branches do not share a working tree.
- After each wave passes its review gate, the main session makes one commit with a plain message, for example `quick marking: wave 3 catalog data`. No `Co-Authored-By` line.
- Fixes from a review gate go into the commit of that wave.

## Waves

Agents in one wave run in parallel in the same working tree, on separate directories. After each wave, `test-runner` runs the checks of the changed packages. The main session reads only the report and `git diff --stat`.

### Wave 0. Setup and fixtures

Main session: Sonnet. Start a new session. Wave 0 can run in parallel with wave 1. Read only this file and the spec.

`provider-prober` (Haiku). Budget: 2 Kinopoisk requests, 6 Shikimori requests, 6 TMDB requests. Record fixtures in `apps/api/src/catalog/fixtures/`:

- Shikimori: `POST /api/graphql` with `animes(ids, limit: 50)`: `franchise`, `status`, `rating`, `isCensored`, `statusesStats`, `kind`, `airedOn`, `related`. One page with Naruto. One HTTP 429 body from the docs, written by hand.
- Kinopoisk: one poster lookup batch with `votes` in `selectFields`.
- TMDB: one discover page with `vote_count`. TV details with `Returning Series`, `Ended` and `Planned`. One discover page of films before 1980 with `vote_count.gte=100`.

### Wave 1. Null progress (pull request 1, merged)

| Agent                  | Model  | Owns                                                                                                                                                                                                                  |
| ---------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `spec-writer`          | Opus   | The null progress rules: [Episode progress](../domain-contract.md#episode-progress), Replication, Local storage, Library UI and Library import. They are in `master`.                                                 |
| `api-implementer-opus` | Opus   | `packages/contracts` (model, merge, backup, CSV import), `packages/local-library` (next entry and backup schema, migration, regenerated validators), `apps/api/src/library` DTOs and mutation service, public library |
| `ui-implementer`       | Sonnet | `progress-control`, `library-card`, `popup-card`, `mobile-entry`, `workspace-editor`: an empty field and no bar for null                                                                                              |

The agents run in this order: `spec-writer`, then the two implementers in parallel. Nothing writes null in this wave. Tests: a null entry survives pull, push, backup, restore, CSV import, list sync export and the local migration. Zero stays zero.

Then: the review gate with `codex review --base master`. Commit. Open pull request 1. After the merge, rebase `quick-marking` on `master` before wave 6, the first wave that writes null.

### Wave 2. Specs

| Agent         | Model | Owns                                                                             |
| ------------- | ----- | -------------------------------------------------------------------------------- |
| `spec-writer` | Opus  | The rows of [Changes to other specs](../quick-marking.md#changes-to-other-specs) |

The owner reads the spec diff before wave 2.

### Wave 3. Shared foundation

| Agent                  | Model | Owns                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api-implementer-opus` | Opus  | `schema.prisma` and one migration: the `CatalogItem` fields, the base queue table with ranks, the private decision table, the queue position table for each owner and filter combination, the durable job table of the six quick marking jobs in [Admin](../quick-marking.md#admin). `packages/contracts`: release state, subject kind, decision kind, session item and decision models, `packages/local-library`: the decision collection schema. Empty Nest modules for the queue, the sessions, the decisions and the Shikimori catalog job. |

After this wave, no later agent changes these shared files. An agent that needs a change reports it. The main session makes it.

Then: the review gate. Commit.

### Wave 4. Catalog data (4 agents in parallel)

| Agent                  | Model  | Owns                                                                                                                                     | Brief                                                                                                                                                                                                                             |
| ---------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api-implementer-opus` | Opus   | The Shikimori catalog job directory, `list-sync/provider-rate-limiter.ts`                                                                | Weekly durable job, GraphQL by `shikimori` reference, viewers, franchise, release state, adult rule. List sync has priority. Stop on 403.                                                                                         |
| `api-implementer`      | Sonnet | `catalog/tmdb.*`, `catalog-import/tmdb-*`                                                                                                | Vote count, TV state, production countries and collection key from each read, the one-time discover vote pass, the one-time detail pass of queue titles, the one-time import before 1980 outside the import limits, admin routes. |
| `api-implementer`      | Sonnet | `catalog/kinopoisk-*`, `catalog-poster/worker*`                                                                                          | `votes` in the poster lookup, the vote pass in the poster share of the day budget, the 90-day reread.                                                                                                                             |
| `api-implementer-opus` | Opus   | The queue module: daily build, `items/batch`, and the shared `catalog/admin/quick-marking` controller that starts and stops all six jobs | Base rank, category factor, caps, exclusions, franchise groups, genre and country of each tile, release year, predecessor IDs, keep last queue.                                                                                   |

Then `ui-implementer` (Sonnet) adds the admin panel sections in `apps/web/src/admin/` for the routes of this wave: the four one-time passes, the Shikimori catalog job and the queue build. It follows [Admin](../quick-marking.md#admin), [Feature jobs](../admin-panel.md#feature-jobs) and the existing job sections.

Then: the review gate. Commit.

### Wave 5. Sessions and private decisions on the server (3 agents in parallel)

| Agent                  | Model  | Owns                                                                           | Brief                                                                                                                                                                                                          |
| ---------------------- | ------ | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api-implementer-opus` | Opus   | The decisions module, the account deletion step, `library/mutation.service.ts` | `GET` and `POST /api/v1/library/mark-decisions`, 500 keys, idempotent, 20,000 limit. Disjoint library and private outcomes in one transaction. Reject stale skips.                                             |
| `api-implementer-opus` | Opus   | The sessions module without `ordering/`                                        | `POST /api/v1/library/mark-sessions`: filters, member eligibility, exclusion of entries, decisions and handled franchises, queue position, wrap, exhausted state. `GET /api/v1/library/incomplete-franchises`. |
| `api-implementer`      | Sonnet | The `ordering/` directory of the sessions module                               | Adaptive order: alternate base rank, sequels of watched titles, decade share with smoothing of five observations. Pure functions with unit tests.                                                              |

Then: the review gate with `/security-review`. The diff has user input, authorization and private data. Commit.

### Wave 6. Client data and the session engine (2 agents in parallel)

| Agent                  | Model | Owns                                                  | Brief                                                                                                                                                                                                         |
| ---------------------- | ----- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api-implementer-opus` | Opus  | `packages/local-library` decision repository and sync | Sync on open, change and reconnect. Retry deduplication. Offline writes stay until acknowledged. Clear on sign-out. No guest data.                                                                            |
| `api-implementer-opus` | Opus  | `packages/library/src/quick-marking/session/`         | Keep the frozen session from the server, processed keys, progress, resume for each filter combination, Undo stack, compensating writes, external change conflicts, finalize. Pure TypeScript with unit tests. |

The session engine is the core of the client. Its unit tests cover the [Verification](../quick-marking.md#verification) rows about Undo, skips and resume. Then: the review gate. Commit.

### Wave 7. Screens (5 agents in parallel)

The mockup of each frame is in [Final mockups](../quick-marking.md#final-mockups). Each agent reads only the files of its row. Each agent adds its i18n keys to the English file only.

| Agent            | Model  | Owns                                                                                                                                        | Frames             |
| ---------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `ui-implementer` | Sonnet | Route `/mark/{category}`, navigation, guest sign-in message with a sign-in button, empty library, library menu, filter bar, library filters | M01, M02, M21, M22 |
| `ui-implementer` | Sonnet | Grid, poster tile, batch bar, Undo bar, title panel                                                                                         | M03, M04, M06–M08  |
| `ui-implementer` | Sonnet | Franchise group panel and nested details, with no rating control                                                                            | M09, M10           |
| `ui-implementer` | Opus   | Cards feed, swipe thresholds, reversal, hint, reduced motion, end of feed review                                                            | M11–M13, M17       |
| `ui-implementer` | Sonnet | Private lists, states, summary, Rate picker after Seen, rating run                                                                          | M14–M16, M18–M20   |

The first agent also wires the device data:

- the website `MarkDecisionTransport`, with the `X-Filecab-Owner` header;
- `startMarkDecisionSync`, started and stopped together with the library replication, and stopped on a session lock;
- the ports of `packages/library/src/quick-marking/session/` (`MarkSessionPorts`);
- `export * from './quick-marking/session'` in `packages/library/src/index.ts`;
- a call to `engine.refresh()` after a resume and on each change of entries or decisions;
- the storage port `exclusive(filterKey, task)` with Web Locks, `Entry.updatedAt` in `MarkLibraryEntry`, and the boolean results of both `discard` methods;
- a call to the decision sync `libraryStatus(phase)` with the library sync status in every tab;
- a stop of the decision sync before `clearDeviceLibrary` or `clearMarkingData` runs.

Then `ui-implementer` (Haiku) adds the Russian strings with plural forms for all new keys. Then: `simplify`, then the review gate. Commit.

### Wave 8. End-to-end tests and checks

1. `ui-implementer` (Sonnet) writes Playwright tests in `tests/e2e/` for the [Verification](../quick-marking.md#verification) rows that need a browser: 40 and 7 titles in Grid, skip count, Undo across pages, no implicit skip in Cards, swipe and menu equivalence, Naruto selection, offline mark and Undo, the guest sign-in state. No layout assertions.
2. `test-runner` (Haiku): `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm check:boundaries`, `pnpm test:integration`, `pnpm test:e2e`. Failures go to the owner of the files.
3. `run` skill: open Grid and Cards at 390 × 844 and at 200% zoom. Compare with the mockups.
4. The review gate on the complete diff with `codex review --base master`. Commit. Open pull request 2.

### Wave 9. Production data (owner and main session)

1. Run the TMDB vote pass, the TMDB detail pass, the import before 1980, the Kinopoisk vote pass and the Shikimori job. Watch them with `/loop 20m` and the Sentry MCP.
2. Build the first queues. Review the first 100 results for each category and decade with `execute_sql_query`.
3. Show the navigation item. Update the [roadmap](../roadmap.md#known-gaps) with the open items.

## Estimated cost by model

| Model  | Work                                                                                                           | Share of tokens |
| ------ | -------------------------------------------------------------------------------------------------------------- | --------------- |
| Opus   | Specs, null progress, foundation, Shikimori job, queue, sessions, decisions, session engine, local sync, Cards | About 60 %      |
| Sonnet | TMDB and Kinopoisk fields, adaptive ordering, four screen agents, end-to-end tests                             | About 32 %      |
| Haiku  | Fixtures, Russian strings, all checks, Codex filter                                                            | About 8 %       |
