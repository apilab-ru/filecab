# Accounts and sessions

## Purpose

This document defines Google login, Filecab sessions, credential storage and account
changes on the website and in the extension. [Backend](backend.md) owns the shared API
rules. [Library API](library-api.md) owns owner data.

## Google authentication

Use Google login only. Do not add password registration or password reset.
Identify an account by its verified Google `sub`. Do not identify it by email.

`GET /api/v1/auth/google/start` accepts `client=website|extension` and an allowlisted `returnTo`:

| Client    | Allowed `returnTo`                                          | Additional input                                   |
| --------- | ----------------------------------------------------------- | -------------------------------------------------- |
| Website   | A configured website origin plus `/`                        | None                                               |
| Extension | `https://<configured-extension-id>.chromiumapp.org/filecab` | Random 43-character `attempt` and S256 `challenge` |

The server generates state, nonce, a Google PKCE verifier and an HttpOnly browser-binding
cookie. Store each login attempt in PostgreSQL. A login attempt is single-use.

The Google callback is `/api/v1/auth/google/callback`. Configure its exact public URL and
register it in Google Cloud. Validate state, code and error separately. Ignore other
callback parameters.

Exchange authorization codes only at the fixed Google HTTPS token endpoint. Verify the
ID-token signature with the fixed Google JWKS endpoint and RS256. Verify issuer, audience,
expiry, issue time, nonce, subject and authorized party when present. Limit request time
and response size. Create the account and its library in one transaction. Do not return
Google tokens to clients. Do not keep Google tokens as Filecab credentials.

## Website and extension login

The website starts login with a redirect. With [memory storage](local-storage.md#website-storage-fallback), open the redirect in a separate window to keep the library tab open. The extension starts login with
`identity.launchWebAuthFlow` in the privileged worker.

Website login sets two HttpOnly cookies with `Path=/` and `SameSite=Lax`:

| Environment | Access cookie           | Refresh cookie           | Secure |
| ----------- | ----------------------- | ------------------------ | ------ |
| Production  | `__Host-filecab-access` | `__Host-filecab-session` | Yes    |
| Local HTTP  | `filecab-access`        | `filecab-session`        | No     |

Website redirects contain no credentials.

The extension callback returns only a single-use exchange code and the initiating attempt.
`POST /auth/exchange` requires the code, the attempt and the original verifier.
Reusable extension tokens appear only in the JSON exchange and refresh responses.
Never put reusable credentials in URLs. Never expose them to content scripts.

Before the extension opens the login window, it reads
`GET /api/v1/auth/extension/config?extensionId=<id>`. This anonymous endpoint:

- validates the 32-letter Chrome extension ID;
- checks database availability and returns HTTP 503 when the database is unavailable;
- returns only the schema version, Google enablement and whether the extension origin is allowed;
- does not read credentials or library data.

When this check fails, the extension keeps its stored credentials and does not open the login window.

## Credentials and session lifetimes

Filecab access and refresh tokens are independent random 256-bit opaque values.
Store them as HMAC-SHA256 hashes with the server session key.

| Value            | Default            | Setting                 |
| ---------------- | ------------------ | ----------------------- |
| Access token     | 900 s (15 min)     | `AUTH_ACCESS_SECONDS`   |
| Absolute session | 2,592,000 s (30 d) | `AUTH_SESSION_SECONDS`  |
| Idle session     | 604,800 s (7 d)    | `AUTH_IDLE_SECONDS`     |
| Login attempt    | 600 s (10 min)     | `AUTH_LOGIN_SECONDS`    |
| Exchange code    | 60 s               | `AUTH_EXCHANGE_SECONDS` |

Each setting must be a validated, bounded positive integer. A session ends at the first
of its absolute or idle expiry. Google and provider tokens follow the expiry from their issuer.

Refresh rotates the credential. Refresh never extends the absolute expiry. Keep consumed
refresh hashes until the session expires, for replay detection. A replayed refresh or a
concurrent duplicate refresh revokes the complete session family, including the new
access token. Commit the revocation before the 401 response. A lost refresh response can
therefore require a new login.

Refresh, issue, logout and owner-wide revocation lock the account row. Library locks stay
independent of account locks.

## Session endpoints

`GET /auth/me`, `POST /auth/refresh`, `POST /auth/logout` and `POST /auth/logout-all`
use the authenticated credential. They never use a submitted owner ID.

- Bearer access is for the extension only. Access cookies are for the website only.
- The website replicates its local library with its access cookie and the `X-Filecab-Owner` header.
- Reject a request that carries both a bearer token and a cookie credential.
- A refresh credential cannot authorize owner reads.
- The website refreshes with cookies. The extension refreshes with a JSON body.
- Responses use `Cache-Control: no-store`.

## Extension credential storage

- Store the refresh token in `storage.local`, restricted to `TRUSTED_CONTEXTS`.
- Store the access token in trusted `storage.session`.
- Serialize login, refresh and logout in the worker.
- Before a refresh, check `GET /api/v1/health/ready`. When the API is not reachable or not ready, keep the refresh credential and report that the API is unreachable. A stopped or restarting API then does not end the session.
- Clear local credentials before the refresh request. Worker suspension or an uncertain result then requires a new login, not a replay.
- Reject messages from content scripts and other extensions.
- Never return credentials to popup or full-page messages.
- A missing worker reply is a recoverable error. It must not replace account state with `undefined`.

Trusted sender checks compare the extension identity, protocol, host and exact path.
They allow query strings and fragments.

## Authentication diagnostics

An authentication failure reports:

- the stage: storage, configuration, browser login, callback, exchange, refresh, account or logout;
- a stable diagnostic code;
- the HTTP status and correlation ID, when available.

Worker console logs contain only these fields and static outcome labels. Never log raw
exception messages, authorization or callback URLs, codes, state, nonce, verifiers,
tokens or response bodies. The UI shows safe guidance. It also shows collapsed public
connection details: extension ID and origin, callback URL and API origin.

## Account deletion

`DELETE /account` deletes the authenticated account and all its data. It uses the
authenticated credential. It never uses a submitted owner ID.

- Lock the account row. Then delete the account in the same transaction.
- The database cascade removes the sessions, the library, the entries, the change history, the username, the external list connections and the catalog data jobs.
- Return 204. For the website, clear the session cookies.
- After the deletion, the API rejects every credential of the account with 401.
- A later Google login with the same Google account creates a new empty account.
- The website sends the `X-Filecab-Owner` header. If a different account is signed in, the API returns 409 and deletes nothing.

## Account changes

Clear private website queries and mutations when the session ends or the owner changes.
Keep account observers active. Check the server identity after a notification.
A cache reset, login redirect, failed request or expired session never authorizes deletion.

Follow [Website sign-out](local-storage.md#website-sign-out) for manual sign-out,
a confirmed account switch and the sign-out included in Delete all data. Notify
[other tabs](local-storage.md#website-tabs). On session expiry, lock the bound library
until the owner signs in again. Keep unbound guest data.

Guest adoption and library replication are separate from login. See [Guest adoption](replication.md#guest-adoption).

## Verification

Test idle and absolute expiry, rotation, replay, concurrent refresh, logout and all-session
revocation. Test account deletion and its cascade. Test OAuth replay and account switching. Live Google consent and the Chrome
identity window need a separate manual check.
