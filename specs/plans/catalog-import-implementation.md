# Implementation plan: TMDB provider, partial import, posters and local search

The design and the decisions are in [catalog-import.md](catalog-import.md). This file defines the order of the work, the agents, the models and the rules that keep the token use low.

## Token rules

| Rule                                 | Why                                                                                                                                                                       |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Start a new session for the work     | The planning session has a long context. Each turn sends all of it again. A new session that reads only the two plan files costs much less.                               |
| The main session only coordinates    | It starts agents, reads their short reports and checks the diff stat. It does not read large files, run tests or write feature code.                                      |
| Fresh agents, not forks              | A fork copies the full context of the main session. A fresh agent with a short brief reads only what it needs.                                                            |
| One brief for each agent             | The brief names the plan section, at most 8 files to read, the files that the agent owns and the files it must not change. The agent does not search the full repository. |
| Shared files change in one wave only | `schema.prisma`, `packages/contracts`, `environment.ts` and the Nest module registration change only in wave 2. Later agents in parallel do not edit the same files.      |
| Fixtures first                       | Wave 0 records real provider responses one time. Implementers use the fixtures and send no live requests. The Kinopoisk day budget stays free.                            |
| Short reports                        | Each agent returns at most 15 lines: changed files, decisions, open issues. No diffs, no logs.                                                                            |
| Cheapest model that is safe          | Haiku for mechanical work and checks. Sonnet for code that follows an existing pattern. Opus for identity, concurrency, the trust boundary and specs.                     |
| Project skills hold repeated rules   | A skill loads only when its topic comes up. It replaces the same paragraph in every brief.                                                                                |
| Checks by `test-runner` only         | Your global rule. It runs the command and returns pass counts or failing tests only.                                                                                      |

## Agents

The agent files are in `.claude/agents/`. The project `test-runner` replaces the global one in this repository.

| Agent                  | Model  | Tools                               | Use                                                                                                                                                                      |
| ---------------------- | ------ | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `spec-writer`          | Opus   | Read, Edit, Write, Grep             | Spec changes in ASD-STE100. Knows `specs/contributing.md#specification-format`.                                                                                          |
| `api-implementer`      | Sonnet | Read, Edit, Write, Grep, Glob, Bash | NestJS, Prisma and class-validator code that follows existing patterns. Writes unit and integration tests.                                                               |
| `api-implementer-opus` | Opus   | Same                                | The same rules, for identity, concurrency and fetch-path code.                                                                                                           |
| `ui-implementer`       | Sonnet | Read, Edit, Write, Grep, Glob       | React components, SCSS and i18n under the AGENTS.md style rules.                                                                                                         |
| `provider-prober`      | Haiku  | Bash, Read, Write                   | Live provider checks and fixture capture. Reads keys from `apps/api/.env`, never prints them. Checks `/v1.5/token` before and after. Has a request budget in each brief. |
| `test-runner`          | Haiku  | Bash, Read, Grep                    | `maxTurns` 10, with the test database steps for `pnpm test:integration`.                                                                                                 |
| `codex-reviewer`       | Haiku  | Bash, Read, Grep                    | Runs `codex review`, reads only the final review, checks each finding in the code, returns at most 10.                                                                   |
| `Explore` (built-in)   | —      | Read-only                           | Find code when a brief cannot name the files. Ask for the conclusion only.                                                                                               |

Each implementer agent file has a short body: read `AGENTS.md`, the named plan section and the brief; touch only the owned files; return the 15-line report.

## Skills

### Available now

| Skill                      | Where                   | Use                                                                                                                              |
| -------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `skill-creator`            | Later                   | Improve the project skills when agents miss a rule.                                                                              |
| `fewer-permission-prompts` | Wave 0                  | Add an allowlist for the read-only commands the agents use, so parallel agents do not stop on prompts.                           |
| `code-review` (`high`)     | After waves 3, 4 and 5  | Correctness review of each wave diff. Use `max` or `ultra` only if you ask for it.                                               |
| `security-review`          | After waves 3 and 4     | Poster fetch path, file system, resolve route, rate limits.                                                                      |
| `simplify`                 | Before the final review | Removes duplication between the adapters and the jobs.                                                                           |
| `run`                      | Wave 6                  | Start the API and the website, and see the posters, the search and the resolve working.                                          |
| `loop`                     | Wave 7                  | Watch the first TMDB import: `/loop 20m check the TMDB import job status and Sentry warnings`.                                   |
| `paseo-committee`          | Only when stuck         | Two high-reasoning agents for a root-cause analysis, for example cross-instance deduplication.                                   |
| Sentry MCP                 | Wave 7                  | `search_issues` for the import and poster warnings.                                                                              |
| WebStorm MCP               | All waves               | `get_file_problems` and `search_symbol` are cheaper than reading full files. `execute_sql_query` checks import counts in wave 7. |

### Project skills

The skills are in `.claude/skills/`. Improve them later with `skill-creator` when agents miss a rule. Each skill is short and points to the spec that owns the rule.

| Skill                     | Content                                                                                                                                                                                                              | Saves                                                                      |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `filecab-catalog-adapter` | How an adapter is built: DTO with class-validator, normalization, references, genre keys and crosswalk, identity service, fixtures, the test list. Examples: `smotret-anime.adapter.ts`, `kinopoisk-dev.adapter.ts`. | The adapter, enrichment and import agents read one page, not two adapters. |
| `filecab-durable-job`     | The job pattern of `CatalogRefreshJob` and `CatalogMatchJob`: claim, lock, cursor, pauses, `ProviderRequestSlot`, Sentry warning, admin routes, integration test setup.                                              | Four job agents in waves 4 and 5.                                          |
| `filecab-code-rules`      | A compact checklist of AGENTS.md: blank lines, JSDoc, no nested ternaries, model placement, component folders, SCSS rules, no Zod, test rules.                                                                       | Every implementer. Fewer review findings.                                  |
| `filecab-spec-ste100`     | ASD-STE100 rules and the spec format: Purpose, Requirements, Verification, tables, no slash lists.                                                                                                                   | `spec-writer` and every later spec edit.                                   |
| `filecab-review-gate`     | The order of checks, the Claude review, the Codex review, the security review, the fixes and the stop rule.                                                                                                          | One review procedure for every wave.                                       |
| `filecab-provider-probe`  | Safe live checks: keys from `.env`, never print them, check budget first, record fixtures in `apps/api/src/catalog/fixtures/`, remove secrets from fixtures.                                                         | Wave 0 and wave 7.                                                         |

Optional later: a hook in `.claude/settings.json` that runs `pnpm format` on changed files after each agent edit. Use `update-config` for it. It removes a formatting round in each review.

## Waves

Agents in one wave run in parallel in the same working tree, on separate directories. Do not use worktrees: the Prisma client and `packages/contracts` build output are shared. After each wave, `test-runner` runs the checks of the changed packages, and the main session reads only the report and `git diff --stat`.

### Wave 0. Setup (main session, Sonnet)

1. Start a new session. Read only this file and the design plan.
2. The agents, the skills and `.mcp.json` (Sentry) exist. Check that `/agents` lists them.
3. The owner runs `fewer-permission-prompts` and approves the allowlist. Agents must not change their own permissions.
4. `provider-prober` (Haiku), budget 4 Kinopoisk requests. Record fixtures:
   - TMDB: film and series details with `translations,external_ids,keywords`; a film whose `en` title is empty; an anime film; one discover page; `movie/changes`; the two genre lists; a 404.
   - Kinopoisk: one 250-ID batch for films and one for TV, with `type`; the 403 day-limit body (write it by hand from the docs, do not cause it); the 400 limit body.
   - Wikidata SPARQL for 3 MAL IDs, and the Wikipedia summary of one article.
   - Smotret: one `afterId` list page with `fields`.

### Wave 1. Specs (1 agent)

| Agent         | Model | Owns                                                                                                                      |
| ------------- | ----- | ------------------------------------------------------------------------------------------------------------------------- |
| `spec-writer` | Opus  | All spec files of [step 1](catalog-import.md#1-specs): the new TMDB and posters specs and the changes to the other specs. |

The owner reads the spec diff before wave 2. The specs are the contract for all later agents, so this review saves the most rework.

### Wave 2. Shared foundation (1 agent)

| Agent             | Model  | Owns                                                                                                                                                                                                                                                                                                                                                              |
| ----------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api-implementer` | Sonnet | The Prisma migration, `packages/contracts` (with `posterUrlRu` and the merge rules), the local entry schema 4 → 5 and its migration, the backup schema, all new environment variables in `environment.ts` and `.env.example`, empty Nest modules for `catalog-poster`, `catalog-search`, `catalog-import` and `catalog-enrichment`, registered in the app module. |

After this wave, no later agent changes these shared files. When an agent needs a change in them, it reports it, and the main session makes it.

### Wave 3. Independent parts (5 agents in parallel)

| Agent                  | Model  | Owns                                                         | Brief                                                                                                               |
| ---------------------- | ------ | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `api-implementer-opus` | Opus   | `apps/api/src/catalog/tmdb.*`, the genre crosswalk           | TMDB adapter, anime rule, Kinopoisk merge table, `en` title fallback.                                               |
| `api-implementer-opus` | Opus   | `apps/api/src/catalog-poster/` without the worker            | Static route, resolve route, deduplication in the process and across instances, limiter, disk store, cap, eviction. |
| `api-implementer-opus` | Opus   | `apps/api/src/catalog-search/`                               | Search documents, `pg_trgm` query, ranking, filters, pagination, fallback.                                          |
| `api-implementer`      | Sonnet | `apps/api/src/catalog-enrichment/`                           | Wikidata and Wikipedia clients, provenance, the anime description job.                                              |
| `ui-implementer`       | Sonnet | `packages/library/src/poster/` and the three card components | Poster mode probe, `usePosterSource`, fallback to the other link, resolve for each visible card, display update.    |

Then: the [review gate](#review-gate).

### Wave 4. Jobs (3 agents in parallel)

| Agent                  | Model  | Owns                                    | Brief                                                                                                                                          |
| ---------------------- | ------ | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `api-implementer-opus` | Opus   | `apps/api/src/catalog-import/tmdb-*`    | Discover by year and month, the queue, the first scan limits, the daily growth, popularity, the Kinopoisk match.                               |
| `api-implementer`      | Sonnet | `apps/api/src/catalog-import/smotret-*` | `afterId` list, details, pace, `SMOTRET_IMPORT_ENABLED`, stop on 403 and 429.                                                                  |
| `api-implementer`      | Sonnet | `apps/api/src/catalog-poster/worker*`   | Poster worker: priority order, Kinopoisk batches of 250 with `type`, host check, day budget from `/v1.5/token`, download fallback, 80 % share. |

Then: the [review gate](#review-gate).

### Wave 5. Updates and UI text (2 agents in parallel)

| Agent             | Model  | Owns                                            | Brief                                                                                         |
| ----------------- | ------ | ----------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `api-implementer` | Sonnet | `apps/api/src/catalog-refresh/` TMDB parts      | Changes feed with the 14-day limit, new titles, the age rule, `upstreamMissing`.              |
| `ui-implementer`  | Haiku  | Footer, Settings, description source line, i18n | TMDB logo and notice, "Wikipedia, CC BY-SA" line, English and Russian strings, CSP `img-src`. |

Then: `simplify`, then the [review gate](#review-gate) on the complete diff with `codex review --base master`.

### Wave 6. Checks and app run

1. `test-runner` (Haiku): `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm check:boundaries`, `pnpm test:integration`, `pnpm test:e2e`. Failing tests go back to the agent that owns the files, with the failure lines only.
2. `run` skill: start the API and the website. Check a search in Russian and English, a poster in each mode and one resolve.

### Wave 7. Live run (owner and main session)

1. Check the free disk space on the server (10.5 GB or more) and create `CATALOG_POSTER_DIR`.
2. Start the TMDB import. Watch it with `/loop 20m` and the Sentry MCP. Check the counts with `execute_sql_query`.
3. Start the poster worker. Then the Smotret import with `SMOTRET_IMPORT_ENABLED=true`. Then the English description job.
4. Update the [roadmap](../roadmap.md#known-gaps) with the open items.

## Review gate

The `filecab-review-gate` skill runs after each code wave, before the owner sees the work:

1. `test-runner` runs the checks of the changed packages. Fix failures first.
2. In parallel: `/code-review high` and `codex-reviewer` (`codex review --uncommitted`). Add `/security-review` for fetch paths, file system, rate limits and user input.
3. Merge the findings. Check each one in the code. Send each confirmed finding to the agent that owns the file.
4. `test-runner` and `codex-reviewer` run again on the fixes. At most 2 fix rounds.
5. The main session reports at most 20 lines to the owner, with the open findings.

A Codex run takes about 5 minutes and uses the Codex account, not Claude tokens. Two model families find different bugs: the first Codex run on these plans found 7 gaps.

Optional second layer: turn on automatic reviews for the repository in the Codex cloud settings. Codex then reviews each pull request on GitHub. A comment `@codex review` asks for a review by hand.

## Estimated cost by model

| Model  | Work                                                                      | Share of tokens |
| ------ | ------------------------------------------------------------------------- | --------------- |
| Opus   | Specs, TMDB adapter, poster route, local search, TMDB import, reviews     | About 55 %      |
| Sonnet | Foundation, enrichment, poster UI, Smotret import, poster worker, refresh | About 35 %      |
| Haiku  | Fixtures, UI text, all checks                                             | About 10 %      |

The largest savings come from the new session, the fixtures and the file ownership. They stop agents from reading the same files again, sending live requests and fixing each other's conflicts.
