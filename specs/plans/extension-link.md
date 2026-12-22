# Plan: Shared sign-in and popup account state

## Goal

- The website and the extension share a sign-in automatically, in both directions, without a second Google login ([NAV-08](../functionality.md#2-surfaces-and-navigation), [Shared sign-in](../auth.md#shared-sign-in)).
- The popup always shows the account state: signed in, signed out, sync paused or account conflict ([Popup account](../library-ui.md#popup-account)).

## Decisions

The owner made these decisions on 2026-12-22.

| Topic                | Decision                                                                                                                                                                                                                         |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Direction            | Share in both directions. Share only when one surface has a session and the other has none.                                                                                                                                      |
| Both signed in       | When both surfaces have a session, do nothing, for every account.                                                                                                                                                                |
| Other bound account  | When the surface without a session has a library bound to another account, do nothing. The API checks `expectedOwnerId` and returns 409.                                                                                         |
| Automatic            | Sharing starts without a user action, also on the connect page. The connect page has no Connect button and no **Use another account**. A manual sign-out blocks automatic sharing to that surface until the user signs in there. |
| Email before sharing | The website does not see the email of the extension account. The manual button says "Sign in with the extension account".                                                                                                        |
| Website after link   | A website link continues as a Google login: guest adoption, or unlock of the same owner library.                                                                                                                                 |
| Account email        | Request the `email` scope. Store the verified email as display data only. Return it from `/auth/me`. Store it in the extension binding (binding schema 1 → 2). No profile picture.                                               |
| Specs                | `specs/extension-storage.md` does not exist. Extension credential storage stays in `auth.md`. The binding stays in `local-storage.md`.                                                                                           |
| Website `returnTo`   | Allow `<website origin>/connect-extension`. After the login, the page requests a new attempt. The website does not store the attempt.                                                                                            |
| CSRF header          | Use the existing `X-Filecab-Request: 1`. The new website endpoints check `Origin` in every `NODE_ENV`.                                                                                                                           |
| Exchange storage     | Use only `LoginExchange`, with a new `client` column and a unique `attempt`. A reused attempt returns 409.                                                                                                                       |
| Website session hint | `filecab.ping` carries `websiteSignedIn`. The worker keeps the hint for 7 days. The hint selects only the popup sign-in path.                                                                                                    |
| Popup Settings       | Remove Settings from the popup in all states. The account menu has the email and Sign out. Export, Restore, sync and session controls stay in the full-page Settings.                                                            |
| Extension IDs        | Production: `poiackckjbminlmppejhfkmjkfpfegkd`. Development: a fixed public `key` in the development manifest. `VITE_EXTENSION_ID` is set for each mode.                                                                         |
| Sessions             | The website session and the extension session are independent. A sign-out on one surface does not end the other session.                                                                                                         |

## Assumptions

These items have no owner decision. The plan uses them until the owner changes them.

- The library pages have no connect banner. Automatic sharing covers them.
- `extensionId` is valid when its origin is in the `EXTENSION_ORIGINS` list.
- The rate limits are 10 requests for each account and 30 requests for each IP address in 60 s for each link endpoint. They are kept in memory, like the public rate limiter.
- The mockups are in `specs/screens/`: `popup-signed-out.png`, `popup-strip-closed.png`, `popup-first-run.png`, `popup-sync-paused.png`, `popup-account-menu.png` and `home-signed-in.png`. There is no connect page mockup. The sync paused mockup shows an avatar in the header, but the spec shows **Sign in** for a signed-out extension.
- Existing accounts have a null email until their next Google login.

## Security notes

- Every script on an allowlisted website origin can start a website link while the extension has a session. This has the same trust level as the website session itself. Keep the website free of third-party scripts and keep a strict CSP.
- The website link code reaches page JavaScript. It is single-use, expires after 60 s and needs the verifier that only the page has.

## Steps

Each step lists the files, the agent and the model. Steps 2, 3 and 4 can run in parallel
after step 1. Steps 5 and 6 can run in parallel after them. The working tree stays
uncommitted, so parallel agents work in the same tree on separate directories. Do not use
worktrees for this feature.

### 1. Shared contracts

- `packages/contracts`: add `email: string | null` to `AccountInfo`. Add typed models for the four website messages, their replies and the reply codes. Add the request and response models of the two link endpoints and the website exchange. Do not add runtime parsers.
- Agent: main session. Model: **Sonnet**. The change is small and all later steps depend on it.

### 2. API

- `apps/api/prisma`: a migration that adds `User.email` (nullable), `LoginExchange.client` (default `extension`) and a unique index on `LoginExchange.attempt`.
- `google.ts`: request `openid email`. Return the subject and the verified email.
- `auth.service.ts`: store the email at each login. Add `extensionLink`, `websiteLink` and `websiteExchange`. Check `client` and `expectedOwnerId` in both exchanges. Map the unique violation to 409.
- `auth.controller.ts`, `auth.dto.ts`: `POST auth/extension/link` (cookie only), `POST auth/website/link` (bearer only, extension `Origin`), `POST auth/website/exchange` (no credentials, website `Origin` and `X-Filecab-Request` in every mode, sets cookies). `GET auth/me` returns `email`. Allow the `/connect-extension` `returnTo`.
- Rate limiter: reuse `PublicRateLimiter`, keyed by account and by IP address.
- Tests: extend `auth.integration.test.ts` with each API case in [Verification](../auth.md#verification), and `google.unit.test.ts` with the email claims.
- Agent: **general-purpose**, model **Opus**. This step is security-critical: CSRF, replay, cross-client codes and the credential boundary.

### 3. Extension worker and manifest

- `wxt.config.ts`: `externally_connectable.matches` with the production website origin. Add the local website origin and the public `key` only in development mode.
- `worker.ts`: `runtime.onInstalled`, `runtime.onMessageExternal` with the external sender check, the four message types, the link attempt, the website hint, the manual sign-out block, the copy of the binding account ID, `expectedOwnerId` and the website link request. Put all of them in the same serialized queue. Send `auth.changed` after a link. After a login or a link, read `/auth/me` so that `auth.status` returns the email. Add a `sign-in` action that removes the block and selects the connect page or `launchWebAuthFlow`.
- `diagnostics.ts`: add the `link` stage and the reply codes.
- Tests: `worker.unit.test.ts` with each worker case in [Verification](../auth.md#verification).
- Agent: **general-purpose**, model **Opus**. The worker is the trust boundary.

### 4. Local library binding

- `packages/local-library`: binding schema version 2 with `email`, the migration from version 1, the email update for the bound account. Report the binding account ID to the worker when it changes. Expose the binding email and the paused and conflict states to the UI.
- Tests: the binding migration keeps the account ID.
- Agent: **general-purpose**, model **Sonnet**.

### 5. Popup UI

- `packages/library` and `apps/extension/src/popup`: follow the popup mockups. The account slot, the account menu with the username, the email, the sync status, **My public library** and Sign out (read the username with the existing `ReadUsername` operation), the account strip with Close and the 7-day or 10-entry rule, the first-run view, the removal of the popup Settings route and its components, the new paused text in the full-page Settings, English and Russian strings. Each part goes in its own component folder with its own stylesheet, as `AGENTS.md` requires. Add stories for each state.
- Agent: **general-purpose**, model **Sonnet**.

### 6. Website

- `apps/web`: `VITE_EXTENSION_ID` in `.env.development` and `.env.production`. An extension client for the four messages. The automatic sharing after the session check, with the website block in `localStorage`. The website link with the verifier in memory and `expectedOwnerId`. **Sign in with the extension account**. The `/connect-extension` route with each state of [Connect extension page](../library-ui.md#connect-extension-page). The home page account chip, the hero note and the ping for Add to Chrome and Open web library, as in `home-signed-in.png`.
- Tests: unit tests for each connect page state, the fragment removal, each row of the sharing rules and the block.
- Agent: **general-purpose**, model **Sonnet**. Use **Opus** if the website session code needs changes to the sign-out and switch flow.

### 7. Browser tests

- `tests/e2e/shared-sign-in.spec.ts`:
  - a website session signs in the extension from `onInstalled`, and the popup shows the account;
  - an extension session signs in the website on page load;
  - two different accounts: nothing changes;
  - a manual sign-out on the website is not undone by the extension.
- Check that no Google window opens.
- Agent: **general-purpose**, model **Sonnet**.

### 8. Checks

- Run `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm check:boundaries`, `pnpm test:integration` and `pnpm test:e2e`. Report only failures and counts.
- Agent: **test-runner**, model **Haiku**. Run it after each step for the changed package, and one time at the end for all checks.

### 9. Review

- Run `/code-review high` and `/security-review` on the complete diff. Fix the confirmed findings.
- Model: **Opus**. For a deeper check before the release, the owner can start `/code-review ultra`.

### 10. Manual check

- Live Google consent with the `email` scope, an install from the Chrome Web Store build, the production extension ID in `EXTENSION_ORIGINS` and `VITE_EXTENSION_ID`. The owner does this check. Then remove the [roadmap gap](../roadmap.md#known-gaps).

## Model summary

| Step                     | Agent           | Model  | Reason                                  |
| ------------------------ | --------------- | ------ | --------------------------------------- |
| 1. Contracts             | Main session    | Sonnet | Small typed change                      |
| 2. API                   | general-purpose | Opus   | CSRF, replay and cross-client codes     |
| 3. Worker and manifest   | general-purpose | Opus   | Trust boundary of the extension         |
| 4. Local library binding | general-purpose | Sonnet | Schema migration with existing patterns |
| 5. Popup UI              | general-purpose | Sonnet | Components, styles, strings, stories    |
| 6. Website               | general-purpose | Sonnet | Route states, messaging, sharing rules  |
| 7. Browser tests         | general-purpose | Sonnet | Playwright with existing fixtures       |
| 8. Checks                | test-runner     | Haiku  | Runs commands and summarizes failures   |
| 9. Review                | code-review     | Opus   | Security review of the complete diff    |
