# Development

## Purpose

This document gives the local setup, the configuration, the database commands and the test
commands. [Backend](backend.md) owns API behavior. [Contributing](contributing.md) owns the
workflow and the [local checks](contributing.md#local-checks). The
[extension README](../apps/extension/README.md) tells how to load and debug the extension.

## Requirements

| Tool       | Version                          |
| ---------- | -------------------------------- |
| Node.js    | 22.12 or later. CI uses Node 24. |
| pnpm       | 12.16.1                          |
| PostgreSQL | 17, for database commands        |

## Setup

Run these commands from the repository root:

```sh
npm install -g pnpm@12.16.1
pnpm install
cp -n apps/api/.env.example apps/api/.env
```

`pnpm install` also installs the Husky pre-commit hook. Run `pnpm prepare` to install it again.

## Development servers

```sh
pnpm dev:web        # React + Vite, http://127.0.0.1:5173
pnpm dev:extension  # WXT + React (Chrome)
pnpm dev:api        # NestJS, http://127.0.0.1:3001
pnpm dev            # Website, API and extension
pnpm storybook      # Component stories, port 6006
```

The API binds to `127.0.0.1:3001`. Set `PORT` in `apps/api/.env` to change the port.
The OpenAPI UI is at `/api/docs` and the JSON is at `/api/docs-json`. Set
`SWAGGER_ENABLED=true` in the production environment file to enable both routes over HTTPS.

## Build and format

```sh
pnpm build
pnpm typecheck
pnpm format        # Fix formatting and lint
pnpm format:check  # Check formatting and lint
```

Nx also runs individual targets, for example `pnpm exec nx build web`,
`pnpm exec nx build extension`, `pnpm exec nx build api` and `pnpm exec nx typecheck library`.

## Configuration

### API

- Edit `apps/api/.env` before you start the API. The API reads this file from any working directory.
- Existing environment variables have priority over the file.
- When the configuration is not valid, startup fails and names only the invalid fields.
- Integrations are disabled by default. A disabled integration needs no credentials.
- `SENTRY_DSN` is optional. The API uses it only when `NODE_ENV` is `production`. Leave it empty to disable Sentry.
- To keep the file outside the repository, use `~/.config/filecab/api.env` with permissions `600`. Link `apps/api/.env` to it.

### Catalog configuration

The owner spec of each variable gives its default and its limits.

| Variable                                                                                                          | Owner                                                         |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `TMDB_ENABLED`, `TMDB_ACCESS_TOKEN`, `TMDB_API_ORIGIN`, `TMDB_IMAGE_ORIGIN`, `TMDB_REQUESTS_PER_SECOND`           | [TMDB](integration-tmdb-spec.md#configuration-and-scope)      |
| `TMDB_IMPORT_MAX_MOVIES`, `TMDB_IMPORT_MAX_TV`, `TMDB_IMPORT_DAILY_TITLES`                                        | [TMDB](integration-tmdb-spec.md#configuration-and-scope)      |
| `SMOTRET_IMPORT_ENABLED`                                                                                          | [Smotret Anime](integration-smotret-anime-spec.md#import-job) |
| `CATALOG_SCHEDULE_ENABLED`, `CATALOG_SCHEDULE_TIME_UTC`                                                           | [Catalog](catalog-spec.md#job-schedule)                       |
| `KINOPOISK_DAILY_REQUESTS`                                                                                        | [Kinopoisk Dev](integration-kinopoisk-spec.md#poster-lookup)  |
| `KINOPOISK_POSTER_SHARE`, `CATALOG_POSTER_DIR`, `CATALOG_POSTER_MAX_BYTES`, `CATALOG_POSTER_DOWNLOADS_PER_SECOND` | [Catalog posters](catalog-posters.md#configuration)           |

- Local search needs the PostgreSQL extensions `pg_trgm` and `unaccent`. The migration creates them. The database user must have permission for `CREATE EXTENSION`.
- In development, set `CATALOG_POSTER_DIR` to a directory outside the repository.

### Production secrets

- Production requires HTTPS website and callback origins.
- Production requires independent base64-encoded 32-byte session and encryption keys. Generate each key with `openssl rand -base64 32`.
- Never reuse example credentials. Use deployment secrets in production, not local credentials.

### Production deployment

- Push API and shared-contract changes to `master` to start the FileCab API workflow.
- Run the workflow manually to deploy the current `master`.
- Build the API and its runtime dependencies on a GitHub-hosted runner.
- Start deployment over SSH. Download the release archive to the VPS over HTTPS.
- Store production runtime configuration in `/etc/filecab-api/api.env` on the VPS.
- Apply committed Prisma migrations before you start the release.
- Check readiness at `https://filecab-api.apilab.ru/api/v1/health/ready`.
- Keep the legacy `/file-cab/` route on its existing service.

### Website deployment

- Push website or shared client changes to `master` to start the website workflow.
- Run the workflow manually to deploy the current `master`.
- Build `apps/web` with `VITE_API_ORIGIN=https://filecab-api.apilab.ru`.
- Publish the static build at `https://filecab.apilab.ru`.
- Allow `https://filecab.apilab.ru` as an exact browser origin in the production API.
- Verify the website and a browser route after deployment.

### Clients

- Optional examples are in `apps/web/.env.example` and `apps/extension/.env.example`.
- Put only public API origins in these files.
- Never put server credentials in `VITE_` or `WXT_PUBLIC_` variables.
- Use the same local host for the website and the API. Use `127.0.0.1` for both.

### Client error reporting

The website and the extension report failures to the Sentry project `apilab/filecab-front`. The DSN is in
`VITE_SENTRY_DSN` for the website and in `WXT_PUBLIC_SENTRY_DSN` for the extension. A missing DSN disables reporting.

- Put the public DSN only in `apps/web/.env.production` and `apps/extension/.env.production`. Development builds do not report.
- Start reporting in the website, the extension popup, the extension full page and the extension service worker. Do not start it in scripts that run in web pages.
- Report uncaught errors, unhandled promise rejections and errors that React catches or recovers from.
- Tag each event with the application: `web` or `extension`.
- Do not record traces, breadcrumbs, user identity or extra data.
- Keep only the origin and the path of the page URL. Remove the query and the hash.

#### Source maps

- A production build uploads its source maps to Sentry when `SENTRY_AUTH_TOKEN` is set. Without the token, the build makes no source maps.
- The upload deletes the source maps from the build. The website and the store archive never contain them.
- The website release is `web@<commit SHA>`. The extension release is `extension@<package version>`.
- The website workflow reads the token from the `SENTRY_AUTH_TOKEN` repository secret. The workflow fails when a source map stays in the build.
- For the extension, set `SENTRY_AUTH_TOKEN` in the shell before `pnpm build:extension`.
- Use an organization token with the `project:releases` and `org:read` scopes. Never put the token in a committed file or in a `VITE_` or `WXT_PUBLIC_` variable.

### Extension ID

The website needs the extension ID to send [website messages](auth.md#website-messages).
Development and production use different IDs.

| Build       | Extension ID source                          | `VITE_EXTENSION_ID`                |
| ----------- | -------------------------------------------- | ---------------------------------- |
| Production  | The Chrome Web Store                         | `poiackckjbminlmppejhfkmjkfpfegkd` |
| Development | The public `key` in the development manifest | `eoejmalflofghlmffkkcogahnjmkminj` |

- Put the development `key` only in the development manifest. The production build has no `key`.
- The `key` is a public value. Do not commit the private key.
- Browser tests use the development build, so they get the development ID.
- Put `VITE_EXTENSION_ID` in `apps/web/.env.development` and `apps/web/.env.production`.
- Add the `chrome-extension://<id>` origin of each build to `EXTENSION_ORIGINS` of its API.

## Database (macOS)

Install PostgreSQL 17 and create the development and test databases:

```sh
brew install postgresql@17
export PATH="/opt/homebrew/opt/postgresql@17/bin:$PATH" # Intel Macs: /usr/local/opt/...
pnpm db:start
createuser --pwprompt filecab_dev
createdb --owner=filecab_dev filecab_dev
createuser --pwprompt filecab_test
createdb --owner=filecab_test filecab_test
```

- Database names for development end in `_dev`. Database names for tests end in `_test`. Production uses neither suffix.
- Set `DATABASE_URL` in `apps/api/.env` to the development database. URL-encode special characters in credentials.
- A shell `DATABASE_URL` has priority over the file.
- `pnpm db:service-status` shows the PostgreSQL 17 service. `pnpm db:stop` stops it and keeps the databases. `pnpm db:start` does not enable startup at login.

```sh
pnpm db:generate  # Generate the Prisma client. No database is necessary.
pnpm db:validate  # Validate the schema and configuration
pnpm db:deploy    # Apply committed migrations. Use this for a new database.
pnpm db:status
pnpm db:migrate   # Create a development migration. Never use it on production.
```

Git ignores the generated Prisma source. The API build and typecheck generate it.

## Google login

1. Create a Google **Web application** OAuth client.
2. Add this authorized redirect URI for local development:

   ```text
   http://127.0.0.1:3001/api/v1/auth/google/callback
   ```

3. Set `GOOGLE_ENABLED=true`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_CALLBACK_URL` in `apps/api/.env`.
4. Run `pnpm db:deploy`, then `pnpm dev`.
5. Open `http://127.0.0.1:5173/` and select **Sign in with Google**.

- Use a different callback URL for production. Register it exactly in Google Cloud.
- Never copy the Google client secret to a client environment file.
- For extension login, add the exact `chrome-extension://<32-character-id>` origin to `EXTENSION_ORIGINS`.
- Login requests the `openid email` scopes. Add the `email` scope to the OAuth consent screen.
- Automated tests use synthetic Google identities. Do a manual check of live Google consent and of the Chrome identity window. A visible Google sign-in screen does not prove a completed code exchange.
- For extension login failures, see [debugging sign-in](../apps/extension/README.md#debugging-sign-in).

## Tests

| Suite                    | Command                 | Needs                                                      |
| ------------------------ | ----------------------- | ---------------------------------------------------------- |
| Unit                     | `pnpm test`             | Nothing                                                    |
| Workspace contracts      | `pnpm test:contracts`   | Nothing                                                    |
| Package boundaries       | `pnpm check:boundaries` | Nothing                                                    |
| Database integration     | `pnpm test:integration` | Test database                                              |
| Browser                  | `pnpm test:e2e`         | Chromium                                                   |
| Extension replication    | `pnpm test:replication` | Disposable test database and Chromium                      |
| Live page rules (manual) | `pnpm test:page-rules`  | Network. See [local checks](contributing.md#local-checks). |

Install Chromium once with `pnpm exec playwright install chromium`.

`pnpm test:e2e` and `pnpm test:replication` build the extension in development mode with
`build:dev`. This build reads `apps/extension/.env.development` when it exists, never
`.env.production`. Without that file, the extension uses the local API at
`http://127.0.0.1:3001`, which the browser tests mock. The build writes to
`apps/extension/output/chrome-mv3-dev`, and the tests load the extension from that folder. The tests start the website with the
Vite development server.

### Database tests

Database tests do not read `apps/api/.env`. In the shell, set `DATABASE_URL` to the
`filecab_test` database and set `NODE_ENV=test`. Then run:

```sh
pnpm db:deploy
pnpm db:status
pnpm test:integration
```

A missing or unreachable database fails the suite. The suite does not skip.

`pnpm test:replication` builds the extension. It tests real Chrome messaging and native
RxDB replication against the API and PostgreSQL.

### CI

CI runs all suites, builds, typechecks and the formatting check. It uses a PostgreSQL 17
service with synthetic credentials. It does not need live provider or Google credentials.

### Package boundaries

The boundary checker reads manifests, imports, re-exports, dynamic imports and TypeScript
path aliases. It rejects non-literal module loading. [Conventions](conventions.md#repository-structure)
define the allowed dependencies. When you change the architecture, update the specs and the
boundary rules together.
