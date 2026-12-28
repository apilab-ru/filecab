# Replication server

## Purpose

This document defines the server side of extension replication.
[Local storage](local-storage.md#replication) owns the client side.
[Library API](library-api.md) owns the shared mutation service.

The extension uses native RxDB replication with stable IDs, tombstones, checkpoint pull,
assumed-master push and conflict responses. RxDB metadata is the only client queue.
The client side is in [Local storage](local-storage.md#replication).

## Pull

Authenticated `POST /replication/pull` uses the v1 shared contract.

- The limit is 1–100.
- Decimal cursors are limited to the PostgreSQL bigint range.
- A checkpoint cursor identifies one owner revision. `entryId` in the checkpoint is information only.
- Read the owner revision and change feed in one RepeatableRead snapshot.
- Return changes in revision order, including complete tombstones.
- When one batch has several changes for one entry, return only its last state. Move the checkpoint over every consumed revision.
- A null checkpoint starts at zero.
- The client continues while `hasMore` is true.
- A missing next revision or a cursor after the current revision returns `SYNC_RESET_REQUIRED`.

## Push

Authenticated `POST /replication/push` accepts 1–100 rows with distinct entry IDs.

1. Validate the complete request shape first. An invalid shape rejects the request and commits nothing.
2. Apply rows in request order through the common owner-locked mutation service.
3. Commit each row independently. An earlier committed row stays committed when a later row fails.

Row results:

| Case                                    | Result                                                                |
| --------------------------------------- | --------------------------------------------------------------------- |
| Stale assumed version                   | Conflict with the current owner document. The row is not changed.     |
| Identity or source conflict             | Conflict with the proposed ID and the current owned document, if any. |
| Invalid row content                     | Indexed validation issue for that row.                                |
| Equivalent retry of an applied proposal | No-op, including creates, deletes and restores.                       |
| UUID owned by another account           | Conflict. Never show the other owner's document.                      |

A row can propose only editable fields, deletion state and an existing catalog
association. Snapshots belong to the server. A proposed entry or an assumed master with a catalog link
has no snapshot. The server ignores a proposed snapshot and uses the snapshot of the
catalog item. A proposed entry without a catalog link sends its snapshot. A conflict returns a
compact server document. The client gets the snapshot with the next pull.

Accepted changes keep the creation time and get a server modification time and version.
`deleted` is the transport deletion field.

Pull and push keep `progress: null` without change. A push row with null progress is valid. See [Episode progress](domain-contract.md#episode-progress).

## Change tracking

CRUD, replication, imports, merges, deletes and restores use the same mutation service.
They publish changes atomically. Owner revisions are serialized through commit.
A timestamp or sequence allocated before commit cannot prove commit order. Cursors must
not lose JavaScript integer precision.

## Conflicts and rejected intent

On a stale-version conflict, keep the current server document. The client keeps rejected
local intent for visible, deliberate reapplication. Client and server conflict rules must agree.

## Sync lifecycle and retention

Replicate only for the explicitly linked authenticated account. Replicate when a surface
opens, after local changes, on reconnect and on manual refresh. Live transport is optional.
Scope replication metadata by account and schema. Never submit pending edits from another account.

Keep history and tombstones for at least 90 days. Until a verified cleanup exists, keep
them without a time limit. Reset after `SYNC_RESET_REQUIRED` keeps pending intent and
prevents resurrection of deleted entries.

## Guest adoption

On either platform, link an unbound guest library without a prompt. Resume replication
when the same owner signs in again. Use identity and source conflict checks and
retry-safe writes. Import requires a revision-bound preview and explicit confirmation.

The extension keeps the device library and unsaved input at sign-out. It offers
[Switch library and Merge data](local-storage.md#account-binding) for another account.
The website treats a confirmed account switch as [manual sign-out](local-storage.md#website-sign-out).
Never adopt a previously bound website library as guest data.

## Verification

Test commit-safe checkpoints, batch retries, rejected-intent recovery, account switching
and history reset. Test that an entry with null progress keeps null through push and pull, and that 0 stays 0.
