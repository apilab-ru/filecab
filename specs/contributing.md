# Contributing

## Workflow

1. Update the affected spec before you change the implementation.
2. Follow [Conventions](conventions.md) and the repository rules in [AGENTS.md](../AGENTS.md).
3. Run the relevant [local checks](#local-checks). Report the actual results in the pull request.
4. Update [Roadmap](roadmap.md) when a known gap opens or closes.

### Change size

- A bug fix, a refactor or a new test that keeps the documented behavior does not need a spec update.
- Update the spec first when a change adds or changes behavior, a public API, a shared model or a database schema.
- Update the spec first when a change touches three or more files and changes behavior.

### Feature workflow

Use these steps for any agent or person who delivers a feature.

1. Read the specs, code and tests of the feature. Search other code only when they are not sufficient.
2. Find conflicts between the specs and the open decisions. Ask the owner about each one. Do not resolve them silently.
3. Update the specs. Then implement the feature.
4. Run the checks in [Local checks](#local-checks) that apply to the changed code.
5. Update the [known gaps](roadmap.md#known-gaps) with the items that stay open.

### Local checks

| Check                      | Command                                      |
| -------------------------- | -------------------------------------------- |
| Format and lint            | `pnpm format:check`, or `pnpm format` to fix |
| Types                      | `pnpm typecheck`                             |
| Unit tests                 | `pnpm test`                                  |
| Package boundaries         | `pnpm check:boundaries`                      |
| Database integration tests | `pnpm test:integration`                      |
| Browser tests              | `pnpm test:e2e`                              |
| Live page rule checks      | `pnpm test:page-rules`                       |

Database integration tests need a dedicated PostgreSQL 17 test database. They do not read `apps/api/.env`.

1. Start PostgreSQL with `pnpm db:start`.
2. Create a test database once, for example `createdb filecab_test`.
3. Set `DATABASE_URL` to that database and set `NODE_ENV=test` in the shell.
4. Apply the migrations with `pnpm db:deploy`.
5. Run `pnpm test:integration`.

Live page rule checks load the real sites. They are not part of `pnpm test:e2e`. Run them manually after a change to `page-rules.json` or `apps/extension/src/page/extract-page.ts`, and before the merge of that change.

Some sites need a sign-in or a browser check. These cases use a local browser profile:

1. Set `FILECAB_PAGE_RULES_PROFILE` to a local directory outside the repository.
2. Run `pnpm test:page-rules:sign-in`, sign in on each tab, then close the browser.
3. Run `pnpm test:page-rules` with the same variable. Without the variable, the run skips these cases.

Every migration folder in `apps/api/prisma/migrations/` must contain `migration.sql`. An empty folder stops `pnpm db:deploy` with error P3015.

### Component stories

The `packages/library` package has Storybook. Run `pnpm storybook` to open it on port 6006. Run `pnpm build-storybook` to make a static copy in `packages/library/storybook-static/`.

- Put a story file next to its component, with the name `<component>.stories.tsx`.
- The Storybook toolbar sets the language and the theme.
- `.storybook/story-providers` supplies the translations, the interface preferences and an empty workspace. Use `.storybook/story-workspace` to give entries to a story. It keeps the saved changes in memory.
- Put shared story data in `.storybook/fixtures.ts`. Do not use network images in stories.
- `pnpm typecheck` also checks the stories. The package build does not include them.

## Code rules

[AGENTS.md](../AGENTS.md) owns the code, model placement, validation, function, constant,
style and test rules. These rules add to it:

- Separate top-level `const`, `enum`, `type` and `interface` declarations with blank lines. Document interfaces.
- Prefer string enums to derived `as const` value sets. Use `Object.values(EnumName)`. Keep serialized values.
- Keep individual IDs, timestamps, versions and cursors as primitives.
- TypeScript checks unused local declarations and parameters. Remove unused imports and components that no application or test uses.
- Keep models that the documented public contract requires.

## Formatting and checks

- `pnpm format` and `pnpm format:check` run ESLint Stylistic and Prettier, including statement spacing and the nested-ternary ban.
- Exclude generated files, build output, lockfiles and local environment files.
- The root `prepare` script installs Husky. lint-staged formats staged files, keeps unstaged edits and blocks failures.
- CI runs the formatting check.
- Test meaningful behavior and regressions. Do not test copies of the implementation or third-party internals.

## Specification format

- Write specs in ASD-STE100: short sentences, one instruction in each sentence, active voice. Do not use slash lists such as "edit/delete".
- Give each file one responsibility. Link to shared rules. Do not repeat them.
- Start each feature spec with Purpose, then Requirements, then Verification. Use short headings.
- Write short, testable rules. Requirements are mandatory unless marked optional.
- Keep requirement IDs. Update links when headings move.
- Use tables for mappings, limits and comparisons.
- Technologies go in [Stack](stack.md). Engineering rules go in [Conventions](conventions.md). Product behavior goes in [Functionality](functionality.md). Provider differences go in integration specs. Optional ideas and known gaps go in [Roadmap](roadmap.md).
- `specs/` holds all normative rules, including protocol and design decisions.
- Do not keep dated investigation logs in specs. Keep only the resulting rule. Put evidence in the pull request.
- Label assumptions and open decisions. Do not resolve conflicts silently. Fixtures do not prove live provider availability.

### Feature specs and shared specs

- A shared spec states a general rule. It does not list the details of each feature.
- A feature spec owns all of the feature: routes, data, catalog fields, device collections, jobs and admin controls, provider use and lifecycle (sign-out, account deletion, backup).
- A feature changes a shared spec only for one of these reasons:
  - It changes a shared rule.
  - It adds one row to the navigation (NAV-02 and NAV-07 in [Functionality](functionality.md#2-surfaces-and-navigation)).
  - It adds one row to the request limit shares of a provider.
- A feature spec also gets a link row in [Specifications](index.md), in the scope table of [Functionality](functionality.md) and in [Roadmap](roadmap.md). It lists its changes to other specs in a "Changes to other specs" table.
