# Backend

## Purpose

This document defines the API foundation and the server-managed parser configuration.
Other backend topics have their own specs:

| Document                             | Owns                                                      |
| ------------------------------------ | --------------------------------------------------------- |
| [Accounts and sessions](auth.md)     | Google login, sessions, credential storage                |
| [Library API](library-api.md)        | Owner library data and operations, public library, backup |
| [Replication server](replication.md) | Pull, push, change tracking and guest adoption            |

[Domain contract](domain-contract.md) owns shared models. [Catalog](catalog-spec.md) owns
catalog services.

## API foundation

### Routes and health

- All routes use `/api/v1`.
- Anonymous `GET /api/v1/health/live` returns `{ schemaVersion: 1, status: "ok" }` without database or provider access.
- `GET /api/v1/health/ready` runs a bounded database probe. It returns the same body on success and a generic retryable 503 on failure.
- Both health routes reject unknown query parameters.

### API versions

- [Poster links](domain-contract.md#posters), [description sources](domain-contract.md#description-sources) and the public poster pairs do not change the API version. The routes stay at `/api/v1`.
- Release the extension before the API when a change adds snapshot fields. The new extension accepts a snapshot with and without the new fields.
- The API accepts a push without the new snapshot fields. A missing `posterUrlRu` is null. A missing `descriptionSources` means the catalog provider.
- The website and the API deploy together. The website does not need a compatibility rule.
- Decision: the owner is the only extension user now. When the extension has other users, a change that breaks older clients gets a new API version.

### Requests and errors

- Every response has a server-generated UUID `X-Correlation-ID`. Never trust a submitted ID.
- Error bodies contain `schemaVersion`, `code`, `status`, `message`, `correlationId` and `retryable`. They can contain field issues and a retry delay.
- Framework, parser and service failures use the same error body. Do not include raw exception messages or rejected values.
- Distinguish authentication, validation, conflict, throttling, service failure and empty results.
- Limit JSON bodies to 1 MiB. Backup routes use their own 10 MiB limit.
- Limit DTO nesting to 32 levels before transformation.
- DTO validation rejects unknown and reserved properties. It does not coerce values.
- Unsafe requests with a body require a JSON content type.
- Define optional, null and clearing semantics for each field. TypeScript types alone do not validate requests.

### CORS and CSRF

- CORS allows only the exact configured website and extension origins, with credentials. It exposes the correlation header and `Retry-After`.
- A disallowed origin gets a structured 403.
- An unsafe request with cookies requires an allowlisted `Origin` and `X-Filecab-Request: 1`. This applies also when the request has an `Authorization` header.
- Requests without cookies also reject untrusted origins.
- When `NODE_ENV` is `development`, accept any origin. CORS returns the request origin with credentials. Skip the cookie check for `Origin` and `X-Filecab-Request`. Never use this mode on a public host. `test` and `production` keep the exact allowlist. The [shared sign-in](auth.md#shared-sign-in) endpoints `POST /auth/extension/link` and `POST /auth/website/exchange` keep their `Origin` and `X-Filecab-Request` checks in every mode.
- Preflight allows only supported methods and explicit headers.

### Production transport

- Run the API behind an HTTPS-terminating proxy. Bind the API to loopback.
- Trust the forwarded protocol only from loopback.
- Reject requests reported as insecure with 403. Send HSTS.
- Operators must block external access to the internal listener.
- Health probes use the same HTTPS proxy.
- Development and test environments can use local HTTP.

### Startup configuration

- Validate the database, origins, ports, integrations and production secrets before listening.
- A configuration failure names the invalid fields and gives static guidance. Never print values.
- An unexpected startup error uses a generic message. Never log raw driver or framework messages.
- `WEBSITE_ORIGINS` holds website URLs. `EXTENSION_ORIGINS` accepts exact Chrome extension origins only. It can be empty before an extension ID exists.
- After listening, log the bound address with scheme, host and port. Do not log paths, queries or credentials.
- Keep development and production credentials and storage separate.
- Validate the catalog import and poster variables at startup. See [Catalog configuration](development.md#catalog-configuration) for the list and the owners.
- An enabled TMDB adapter needs `TMDB_ACCESS_TOKEN` and a writable `CATALOG_POSTER_DIR`. Otherwise startup fails.

### Logging and error reporting

Request logs contain the correlation ID, method, status and elapsed time. If a production
request takes more than three seconds, include the route template and the elapsed time for
PostgreSQL, each upstream provider and the rest of the request. Count overlapping work
once within each part. Times for different parts can overlap. The time for the rest of the
request excludes time with any measured work in progress. Also record slow requests that
end before the API sends the full response. Never log full URLs, query strings, headers,
bodies, exception objects, credentials, codes, tokens, notes or page content.

The API can report failures to Sentry when `SENTRY_DSN` is set and `NODE_ENV` is `production`.
In all other modes, the API sends no events. Startup checks the DSN format in every mode. A missing DSN disables
reporting and does not stop startup.

- Report unexpected errors and 5xx responses. Do not report expected client errors as errors.
- Send one warning with the timing breakdown for each slow production request. Group the
  warnings by HTTP method and route template. Use the correlation ID to find the request log.
- Also report a missing catalog genre mapping as a warning. See [Catalog genres](catalog-spec.md#genres).
- Also report a list sync job that stops with an unexpected error or a final provider failure, and the first rejected import entry of a job. Do not report expected stops: lost authorization, an incomplete scan or a changed connection. Tags give the provider, the job kind and the error code. Titles and provider values stay out of the event.
- Report each response once, through one common path for controllers and middleware.
- Include the HTTP method and the Express route template. Do not include path parameter values or query text.
- Omit request bodies, headers, parameter values, user identity, extra data and breadcrumbs.
- Keep controlled error codes and messages with the stack trace. Replace unknown exception messages with a generic description.
- For a database error, add the available values: the Prisma code, the PostgreSQL or network error code and the driver error kind. Some connection errors have only the kind, for example `DatabaseNotReachable`. Add the codes to the event message. Use the kind when there is no PostgreSQL or network code. Do not include the database message, the query, the table names, the column names or the values.
- Provider diagnostics keep only the origin, operation, failure stage, elapsed time, upstream status and a bounded network error code. Provider schema failures add the schema stage, bounded field paths and a response excerpt. The excerpt is the JSON of the first invalid item in the response list, or of the response when no item is invalid. It has at most 2,000 characters. It contains only public provider catalog data.
- A catalog data job that fails adds the job ID, the job position, the code and safe message of the API error and the provider diagnostic. The event message names the safe message of the API error.
- Never include URLs with queries, full response bodies, headers, search text, user field values or credentials.

`POST /api/v1/diagnostics/admin/error-report` checks the error reporting of a deployed API:

- Only an account in `CATALOG_OPERATOR_ACCOUNT_IDS` can use this route. See [Genres](catalog-spec.md#genres) for the development exception.
- The route always fails with HTTP 500 and the message `Error reporting test`. The failure uses the common reporting path.
- Each call sends its own event, also when the calls are consecutive.
- The response has a correlation ID. The Sentry event has the same value in the `correlation_id` tag.
- The response does not show if Sentry received the event. Find the event in Sentry.

Test event creation with an isolated Sentry transport. Tests must not send events to the
configured project.

### Swagger

Generate OpenAPI with `@nestjs/swagger`. Serve the UI at `/api/docs` and JSON at
`/api/docs-json`. Enable these routes outside production. In production, enable
them only when `SWAGGER_ENABLED=true`. Require HTTPS through the trusted proxy.
Disable YAML.

Swagger adds `X-Filecab-Request: 1` to each request. When Swagger is enabled in production,
trust the exact origin `https://filecab-api.apilab.ru` for API requests. Do not add this
origin to `WEBSITE_ORIGINS`, because that list also controls login destinations and account links.

Document actual parameters, bodies, responses, status codes, bounds and nullable fields.
Document anonymous and authenticated access, the bearer and cookie security schemes and
the CSRF header. Use synthetic examples. Add the DTO and its documentation in the same change.

## Server-managed parser configuration

### Declarative rules

Serve versioned hostname and path mappings, selectors, approved attributes, known fields
and fixed fallbacks for the bundled extraction engine.

- Never serve executable JavaScript, expressions or interpreter commands.
- A new capability requires a new engine release.
- Configuration cannot grant permissions or start background page collection.

### Source and publication

- The configuration is one JSON file in the repository: `packages/contracts/src/domain/page-rules.json`. Review it like code.
- The API validates the file at startup. An invalid file stops the startup.
- `GET /api/v1/page-rules` serves the file without sign-in. Send an `ETag` and `Cache-Control`. Answer a matching `If-None-Match` with HTTP 304.
- A reviewed commit publishes a change. The live page rule checks (`pnpm test:page-rules`) must pass before the merge.
- Git history is the audit history.
- A rollback reverts the file in a new commit and deploys it. Increase the revision in each change, also in a rollback.

### Compatibility

- Include the schema version, the revision and the minimum engine version.
- The extension uses a served configuration only when it supports the schema and the engine version.
- The extension keeps the last valid configuration and a bundled default. The bundled default is the same file at build time.

### Page data minimization

Extract data in the extension after a user action. Send only the structured metadata
that matching needs. Never send full HTML or browsing history. Page parsers and catalog
providers are independent.

## Verification

Test the error body, CORS and CSRF, production transport, startup configuration, logging
privacy, provider failure and parser rollback. Use deterministic fixtures. Report
authorized live checks separately.
