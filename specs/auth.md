# Accounts and sessions

## Purpose

This document defines Google login, Filecab sessions, credential storage and account
changes on the website and in the extension. [Backend](backend.md) owns the shared API
rules. [Library API](library-api.md) owns owner data.

## Google authentication

Use Google login only. Do not add password registration or password reset.
Identify an account by its verified Google `sub`. Do not identify it by email.

Request the `openid email` scopes. Store the email of the ID token only when
`email_verified` is true. Otherwise store null. Update the stored email at each login.
The email is display data for its owner only:

- Never use the email to find, match or merge accounts.
- Never show the email in a public library or send it to another account.
- Do not store the Google name or profile picture.

`GET /api/v1/auth/google/start` accepts `client=website|extension` and an allowlisted `returnTo`:

| Client    | Allowed `returnTo`                                           | Additional input                                   |
| --------- | ------------------------------------------------------------ | -------------------------------------------------- |
| Website   | A configured website origin plus `/` or `/connect-extension` | None                                               |
| Extension | `https://<configured-extension-id>.chromiumapp.org/filecab`  | Random 43-character `attempt` and S256 `challenge` |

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

## Shared sign-in

The website and the extension share a sign-in automatically. When one surface has a
session and the other surface has no session, the surface without a session gets its own
session for the same account. It does not open a second Google window.

Each surface keeps its own session and its own refresh credential. No surface gives its
cookies or tokens to the other surface. The signed-in surface only approves a single-use
exchange code for an attempt that the other surface started. The verifier stays with the
surface that started the attempt, so a stolen code is not sufficient for an exchange.

The website session and the extension session are independent. A sign-out on one surface
does not end the session of the other surface.

### Sharing rules

"Bound to A" means that the device library has an [account binding](local-storage.md#account-binding) to account A.

| Website                                   | Extension                                 | Result                                        |
| ----------------------------------------- | ----------------------------------------- | --------------------------------------------- |
| Signed in as A                            | Signed out, library unbound or bound to A | [Extension link](#extension-link)             |
| Signed out, library unbound or bound to A | Signed in as A                            | [Website link](#website-link)                 |
| Signed in                                 | Signed in, any account                    | Nothing                                       |
| Signed in as A                            | Signed out, library bound to B            | Nothing. The extension shows Sync paused      |
| Signed out, library bound to B            | Signed in as A                            | Nothing. The website keeps the library locked |
| Signed out                                | Signed out                                | Nothing                                       |

- The surface that receives the session checks the account of its binding. The API returns 409 when the account of the code is not the expected account, and issues no session. See `expectedOwnerId` below.
- A shared sign-in never switches or merges a library.

### Automatic sharing

Only the website can see the state of both surfaces, so the website starts each sharing.

- The website sends [`filecab.ping`](#website-messages) when a page loads, after its session check, and after each website sign-in.
- When the [sharing rules](#sharing-rules) permit it, the website starts the extension link or the website link without a user action.
- After `runtime.onInstalled` with reason `install`, the worker opens the [connect page](library-ui.md#connect-extension-page). The page starts the extension link automatically.

A manual sign-out blocks automatic sharing to that surface. Without this block, the
other surface signs the user in again at once.

| Surface   | Set the block                                         | Remove the block                                                                                          | Store                   |
| --------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------- |
| Extension | Sign out, Sign out everywhere and Delete all data     | Popup **Sign in** and each completed sign-in in the extension                                             | Trusted `storage.local` |
| Website   | Manual sign-out, Sign out everywhere, Delete all data | **Sign in with Google**, **Sign in with the extension account** and each completed sign-in on the website | Website `localStorage`  |

- An expired or revoked session does not set the block.
- The block is not a credential. It contains only a flag and a time.
- A blocked extension replies `sign-in-blocked` to `filecab.link-request`.
- A blocked website does not start the website link. It shows **Sign in with the extension account** when the extension has a session. This action starts the website link and removes the block.

### Website messages

The website sends messages with `chrome.runtime.sendMessage(<extension ID>, message)`.
The worker accepts only these types. It ignores unknown fields.

| Type                   | Request fields                           | Reply                                              |
| ---------------------- | ---------------------------------------- | -------------------------------------------------- |
| `filecab.ping`         | Optional `websiteSignedIn: boolean`      | `{ installed: true, version, signedIn }`           |
| `filecab.link-request` | None                                     | `{ attempt, challenge }`, or `{ ok: false, code }` |
| `filecab.link`         | `attempt` and `code`, 43 characters      | `{ ok: true }`, or `{ ok: false, code }`           |
| `filecab.website-link` | `attempt` and `challenge`, 43 characters | `{ ok: true, code }`, or `{ ok: false, code }`     |

- `signedIn` is true when the extension has stored credentials. The ping reply has no account data, no email and no owner ID.
- The worker answers `filecab.ping` outside the credential queue, so that slow requests cannot hide the extension. When the access token has expired, the worker checks the session in the background. The next ping then reports a revoked session as signed out.
- A missing reply or `runtime.lastError` tells the website that the extension is not installed.
- When the extension has stored credentials, `filecab.link-request` and `filecab.link` reply `already-signed-in`. The worker does not change the credentials, the attempt or the library.
- Replies never contain tokens, verifiers or account data. Only the `filecab.website-link` reply contains a single-use exchange code.

Reply codes:

| Code                | Cause                                                                                                          |
| ------------------- | -------------------------------------------------------------------------------------------------------------- |
| `already-signed-in` | The extension has stored credentials                                                                           |
| `signed-out`        | `filecab.website-link` while the extension has no credentials                                                  |
| `sign-in-blocked`   | The extension has the manual sign-out block                                                                    |
| `attempt-expired`   | No open attempt, a different attempt or an expired attempt                                                     |
| `account-mismatch`  | The API returned 409 because the account is not the bound account, or the worker does not know the binding yet |
| `invalid-request`   | A field is missing or has a wrong format                                                                       |
| `api-unreachable`   | The API request did not get a response                                                                         |
| `exchange-rejected` | The API rejected the request                                                                                   |

### External sender check

`runtime.onMessageExternal` applies these checks before it reads the message:

1. The sender has no `id`. A sender with an `id` is an extension.
2. The sender origin is `sender.origin`. When it is missing, use `new URL(sender.url).origin`. When both are missing or invalid, reject the message.
3. The sender origin is equal to an allowlisted website origin.

Reject every other sender without a reply body. The manifest
`externally_connectable.matches` contains only the production website origin.
A development build also contains the local website origin. Do not add `ids` or other hosts.

### Exchange codes

Both directions use the `LoginExchange` table.

- A row has a `client` value: `extension` or `website`. `POST /auth/exchange` accepts only `extension` codes. `POST /auth/website/exchange` accepts only `website` codes.
- `LoginExchange.attempt` is unique for every client, also for the Google login. A reused attempt returns 409.
- A code expires after `AUTH_EXCHANGE_SECONDS`. A code is single-use. A wrong client, attempt or verifier does not consume the code. A wrong `expectedOwnerId` consumes the code.
- Both exchanges accept an optional `expectedOwnerId`. When it is present and the account of the code is different, return 409 and issue no session.
- The new session has the normal lifetimes of its client.
- Both link endpoints return 503 when Google login is disabled.
- Limit each link endpoint to 10 requests for each account and 30 requests for each IP address in 60 s. Return 429 with `Retry-After`.
- Respond with `Cache-Control: no-store`. Do not log codes, attempts, challenges or verifiers.

### Extension link

The extension link gives the extension a session for the account of the website session.

The worker creates a link attempt: a random 43-character `attempt`, a PKCE verifier and its
S256 `challenge`.

- The worker stores the attempt, the verifier and the expiry in trusted `storage.session`. The attempt expires after 600 s, the default of `AUTH_LOGIN_SECONDS`.
- Keep a maximum of one open link attempt. A new attempt replaces the previous attempt.
- Do not create a link attempt when the extension has stored credentials or the block.

| Trigger                                                            | Result                                   |
| ------------------------------------------------------------------ | ---------------------------------------- |
| `runtime.onInstalled` with reason `install`                        | Open the connect page in a new tab       |
| Popup **Sign in** while the [website hint](#website-hint) is fresh | Open the connect page in a new tab       |
| A `filecab.link-request` message from the website                  | Reply with the attempt and the challenge |

The connect page address is
`<website origin>/connect-extension#attempt=<attempt>&challenge=<challenge>`.
Put these values only in the URL fragment, so that the server and its logs do not get them.
The page reads the fragment. Then it removes the fragment with `history.replaceState`.

`POST /api/v1/auth/extension/link` creates the code:

- Authenticate with the website access cookie only. Reject a bearer token with 401. Reject a request with a bearer token and a cookie with 401.
- Require an `Origin` header that is equal to a configured website origin. Otherwise return 403. Apply this check in every `NODE_ENV`, also in `development`.
- Require `X-Filecab-Request: 1`. Otherwise return 403.
- Validate the body `{ extensionId, attempt, challenge }` with class-validator. `extensionId` has 32 letters from `a` to `p`. `attempt` and `challenge` match `^[A-Za-z0-9_-]{43}$`. An invalid body returns 400.
- `extensionId` must be in `EXTENSION_ORIGINS`. Otherwise return 400.
- Return 200 with `{ code }`, an `extension` code for the account of the cookie.

On `filecab.link`, the worker:

1. Checks the external sender, the format of the fields, the stored credentials and the block.
2. Checks that the attempt is the open attempt and that it has not expired.
3. Calls `POST /auth/exchange` with the code, the attempt, the stored verifier and `expectedOwnerId`. `expectedOwnerId` is the account of the binding, when the library has a binding.
4. Stores the credentials as after `launchWebAuthFlow`.
5. Deletes the attempt after the exchange request, for each result.
6. Replies `{ ok: true }` or `{ ok: false, code }`.
7. After a success, sends `auth.changed` to the open popups and full pages.

The worker keeps a copy of the binding account ID in trusted `storage.local`. The extension
pages update this copy when the binding changes. The copy is not a credential.

- A new installation stores the copy as unbound before it opens the connect page.
- Until the copy exists, the worker refuses each link with `account-mismatch`.
- After `account-mismatch`, the worker deletes the [website hint](#website-hint). The next popup **Sign in** then starts the Google login.
- Before it refuses a link with `already-signed-in`, the worker checks its session with the API. A session that the API rejects is cleared. An unreachable API keeps the session.

After the link, an unbound guest library follows [Guest adoption](replication.md#guest-adoption).
A library of the same account resumes replication.

### Website link

The website link gives the website a session for the account of the extension session.

1. The website creates a random 43-character `attempt`, a PKCE verifier and its S256 `challenge`. It keeps the verifier only in page memory. It never stores the verifier.
2. The website sends `filecab.website-link` with the attempt and the challenge.
3. The worker checks the external sender and its stored credentials. It calls `POST /api/v1/auth/website/link` with its bearer access token, the attempt and the challenge. It replies `{ ok: true, code }`.
4. The website calls `POST /api/v1/auth/website/exchange` with the code, the attempt, the verifier and `expectedOwnerId`. `expectedOwnerId` is the account of the website binding, when the website library has a binding.
5. The API sets the website session cookies and returns `{ schemaVersion: 1, ownerId, email }`.
6. The website continues as after a Google login. It follows [Website first sign-in](local-storage.md#website-first-sign-in) or unlocks the library of the same owner.

`POST /api/v1/auth/website/link`:

- Authenticate with an extension bearer access token only. Reject a cookie with 401.
- Require an `Origin` header of an allowlisted extension origin. Otherwise return 403.
- Validate the body `{ attempt, challenge }` with class-validator. An invalid body returns 400.
- Return 200 with `{ code }`, a `website` code for the account of the bearer token.

`POST /api/v1/auth/website/exchange`:

- Reject an `Authorization` header with 401.
- Require an `Origin` header that is equal to a configured website origin and `X-Filecab-Request: 1`, in every `NODE_ENV`. Otherwise return 403.
- Validate the body `{ code, attempt, verifier, expectedOwnerId? }` with class-validator.
- An invalid, expired or used code, a wrong attempt or a wrong verifier returns 401.
- On success, replace the website session cookies. Do not revoke an earlier website session in this request.

### Website hint

The extension cannot read the website session. `filecab.ping` carries `websiteSignedIn`.

- `websiteSignedIn: true` stores the current time as the website hint in trusted `storage.local`. `false` deletes the hint.
- The hint is fresh for 7 days.
- The hint selects only the sign-in path. It never authorizes an operation.
- Popup **Sign in** removes the block. Then it opens the connect page when the hint is fresh. Otherwise it starts `launchWebAuthFlow`.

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

- `GET /auth/me`, `POST /auth/website/exchange` and a website `POST /auth/refresh` return `{ schemaVersion: 1, ownerId, email, operator }`. `email` is the stored email or null.
- `operator` is true for a [catalog operator](admin-panel.md#access). It controls only the display.
- Bearer access is for the extension only. Access cookies are for the website only.
- The website replicates its local library with its access cookie and the `X-Filecab-Owner` header.
- Reject a request that carries both a bearer token and a cookie credential.
- A refresh credential cannot authorize owner reads.
- The website refreshes with cookies. The extension refreshes with a JSON body.
- Responses use `Cache-Control: no-store`.

## Extension credential storage

- Store the refresh token in `storage.local`, restricted to `TRUSTED_CONTEXTS`.
- Store the access token in trusted `storage.session`.
- Serialize login, the [extension link](#extension-link), the [website link](#website-link), refresh and logout in the worker.
- Before a refresh, check `GET /api/v1/health/ready`. When the API is not reachable or not ready, keep the refresh credential and report that the API is unreachable. A stopped or restarting API then does not end the session.
- Clear local credentials before the refresh request. Worker suspension or an uncertain result then requires a new login, not a replay.
- Reject messages from content scripts and other extensions.
- Never return credentials to popup, full-page or website messages.
- A missing worker reply is a recoverable error. It must not replace account state with `undefined`.

Trusted sender checks compare the extension identity, protocol, host and exact path.
They allow query strings and fragments. `runtime.onMessage` accepts only the popup and
the full page.

The allowlisted website origins are the only external senders. `runtime.onMessageExternal`
accepts only the [website messages](#website-messages) of the shared sign-in.

## Authentication diagnostics

An authentication failure reports:

- the stage: storage, configuration, browser login, callback, exchange, link, refresh, account or logout;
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
- The database cascade removes the sessions, the library, the entries, the change history, the username, the external list connections, the catalog data jobs and all other owner data. Each feature spec names its owner data and links it to the account, so the cascade removes it.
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

For the shared sign-in, test:

- the extension link endpoint with a valid cookie, without a cookie, with a bearer token, with a wrong `Origin`, without `X-Filecab-Request`, with a wrong extension ID, with a reused attempt and over the rate limit;
- the website link endpoint with a valid bearer token, with a cookie, with a website `Origin`, with a reused attempt and over the rate limit;
- for both exchanges: a code that is used two times, an expired code, a wrong verifier, a code of the other client and a wrong `expectedOwnerId`;
- the external sender checks, unknown message types, an expired or unknown attempt, one open attempt, an extension with credentials, the block, and replies without tokens;
- serialization of the links with refresh and logout;
- each row of the sharing rules, and that a manual sign-out on one surface is not undone by the other surface;
- the connect page states and the removal of the fragment;
- end-to-end: a website session signs in the extension, and an extension session signs in the website, without a Google window.

Check manually the live Google consent with the `email` scope, an install from the Chrome
Web Store and the production extension ID.
