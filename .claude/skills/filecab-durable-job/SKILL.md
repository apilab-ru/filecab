---
name: filecab-durable-job
description: The Filecab pattern for durable background jobs (catalog refresh, catalog match, import, poster and enrichment workers) with claims, locks, cursors, provider pauses and admin routes. Use when you add or change a server job in apps/api.
---

# Durable job

Example: `apps/api/src/catalog-refresh/catalog-refresh-runner.ts`. Also `catalog-match/catalog-match-runner.ts`.

## Model

- One Prisma model for each job kind: `id`, `provider`, `state` (queued, running, completed, failed), `cursor`, `counts` (JSON), `pauses`, `runAfter`, `lockedUntil`, `createdAt`, `finishedAt`.
- A partial unique index in SQL allows one active job for each provider: `ON CONFLICT ("provider") WHERE "state" IN ('queued', 'running') DO NOTHING`.
- Indexes: `[state, runAfter]` and `[provider, createdAt]`.

## Runner

- `onApplicationBootstrap` starts an unref'd interval timer. `onModuleDestroy` clears it.
- `tick()` enqueues due jobs, then `drain()`. It catches all errors and reports them to Sentry, so the poll never stops.
- `drain()` runs `runOnce()` until no job is ready. A `running` flag stops overlapping calls.
- `runOnce()` claims one job with `UPDATE … WHERE id = (SELECT … FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING id`. It claims a queued job whose `runAfter` is due, or a running job whose lock expired.
- Use database time (`now()`) for claims, waits and status. Not process time.
- Extend `lockedUntil` before each item. Process a small batch, then requeue.

## Provider limits

- Wait `PROVIDER_PACE_MS[provider]` after each request.
- `providerPause(error, pauses)` turns a rate limit, an outage or a timeout into a pause with `runAfter` in the future. After `MAX_PROVIDER_PAUSES` (40), the job fails.
- `itemFailure(error)` marks an error that fails only one item. Report it to Sentry as a warning with the job ID, the provider, the external ID, the catalog ID and the reason. Continue the job.

## Routes

- `POST /api/v1/catalog/admin/<job>` starts or returns the active job. `GET` returns the last job.
- Guard them with `CATALOG_OPERATOR_ACCOUNT_IDS` (see `catalog/catalog-operator.ts`).

## Tests

Integration tests on the test database, like `catalog-refresh.integration.test.ts`: continuation after a restart, an expired lock taken by another runner, a pause on 429, a failure of one item, one active job for each provider.
