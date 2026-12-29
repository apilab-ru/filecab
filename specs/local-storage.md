# Local storage

## Purpose

This document defines device persistence and replication of the owner library in the
extension and on the website. [Replication server](replication.md) defines the server side
of replication. The public library does not use local storage. See
[Public library](library-api.md#public-library).

## Platforms

The extension and the website use the same local library code, from the
`packages/local-library` package. The rules of this document apply to both platforms,
except for these differences:

| Rule                     | Extension                                                       | Website                                                                          |
| ------------------------ | --------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Surfaces                 | The popup and the full page                                     | Each open tab of the website library                                             |
| Server requests          | Through the [worker bridge](#worker-bridge), with bearer access | Directly, with the website session cookies and the `X-Filecab-Owner` header      |
| Sign-out                 | Keeps the device library                                        | Deletes the local database. See [Website sign-out](#website-sign-out).           |
| Storage is not available | Enter recovery                                                  | Use volatile storage. See [Website storage fallback](#website-storage-fallback). |
| Offline start            | The extension pages load offline                                | The website has no service worker. A page load needs the network.                |

## Local database

- RxDB with Dexie is the source of truth for the device library.
- Use one database with the fixed name `filecab-local`. The extension and the website have different origins, so they have different databases.
- All surfaces open this database directly, with multi-instance notifications.
- No library write depends on a running MV3 worker.
- Use Web Locks to serialize access to the persistent database across surfaces.
- In the extension, when Web Locks are missing or storage access fails, enter recovery. Never use volatile storage instead.

A guest can use an unbound library on either platform. At sign-in, merge only an
unbound guest library into the account. See [Account binding](#account-binding).
Keep interface settings separate. Never store credentials in library or settings collections.
In the extension, sign-out keeps the device entries and the open editor.

### Website session

- Before you show a bound library on a new page, verify that the session belongs to its owner. Keep the library private while the check is in progress.
- If the network fails in an open library, keep local access and pending changes. Retry replication when the connection returns.
- If the access cookie expires, try the [session refresh](auth.md#session-endpoints) first. A network error or a server error does not prove that the session expired.
- If the session has ended, stop replication and lock the bound library in all tabs. Hide private data and drafts. Show “Sign in again” with a link to Settings. Keep the database, binding, pending changes and recovery issues. Never open this library as a guest.
- When the same owner signs in again, unlock the library and resume replication from its checkpoint. A different owner must complete the account switch below.
- A guest with no binding can continue to use the guest library without a session.

### Website sign-out

Delete the website database only when the user signs out manually. This includes the Sign out everywhere action
on this device and a deliberate switch to another account. Delete all data
includes manual sign-out after the server confirms deletion. A session that ends on
another device only locks this library.

1. Serialize sign-out and account switches across tabs. Pause writes and replication for the old owner in all tabs. Check for pending changes, recovery issues and unsaved input. If any exist, warn the user that these changes will be lost. Ask for confirmation before the action. Cancel keeps the data and resumes access for the verified owner.
2. Record the confirmed action and the old generation before the request. For sign-out, end the server session. If the request fails, cancel the record and keep the database. Notify the other tabs to check the session and release the pause. Check the session again before you resume access. For an account switch, verify the new owner. A failed or canceled login cancels the record and keeps the data. Do not revoke the new session.
3. Record that the old database must be deleted. Send a sign-out event to the other tabs. Close the old editor and database connections. Clear private queries and mutations. Keep interface settings.
4. Delete the old database, including replication metadata, recovery issues, journals and [feature collections](#feature-collections). If a connection blocks deletion, keep the library locked and retry when the connection closes. After an interruption, complete the recorded deletion before you open another library.
5. After sign-out, show an empty guest library in the tab that started the action. After a switch, create an empty database for the new owner and download that account's library. Never copy or upload entries from the previous account.

If the browser closes before the result is known, keep the old library locked.
Ask the user to resume or cancel the recorded action. Never infer consent to delete
from a missing session. Only resume cleanup automatically after confirmed success.

If the session already belongs to a different account, keep the old library locked.
Require an explicit switch before deletion. Cancel leaves the old library locked until
its owner signs in again. Never offer Merge data for a bound website library.

### Website tabs

Use the website account event channel. Send the event type and a library generation,
without credentials or entries. A session lock preserves the database. A sign-out event
closes each old connection and clears private state. Show “Sign in again” in the other
library tabs. Do not redirect all tabs to Google. Only the initiating tab deletes the
database during normal operation.

Advance the generation only after the action succeeds. Keep the current generation and any pending deletion outside the library database.
On startup and when a tab resumes, check this state before showing private data.
Reject writes and replication results from an old generation. A tab that missed an
event must close its old connection and check the session again. Never let a late
event delete or reopen a newer library.

### Website storage fallback

If IndexedDB or Web Locks are unavailable, use a separate RxDB memory database in
each tab. Serialize operations within the tab. Each tab runs its own replication. Check pending changes in all open memory tabs before sign-out or a switch. Clear each old memory instance on sign-out.
Account events still apply to all tabs. A failed read of an existing database requires
[recovery](#schemas-and-recovery). Never replace unreadable data with an empty library.

Show a notice that a reload or a closed tab loses guest data and pending changes.
Acknowledge a save after the memory write. Keep the library tab open during login.
Start the Google redirect in a separate window and verify the account in the original
tab before guest adoption. If the window cannot open, keep the data and offer Retry.

### Offline work

Support browsing, filters, edits, deletion, Undo, import, export and restore with
available snapshots. Manual creation is available only in the extension popup.
Show catalog operations as offline. In persistent storage, acknowledge a save only
after a durable write. Keep pending changes across restarts and worker shutdown.

## Entries and revisions

- Store one document for each entry. It contains the snapshot, sources, tombstone state and local revision data.
- Each single-entry write stores its next local revision and a millisecond update time in the same document.
- The library revision is the highest revision of all documents, including tombstones. Never remove tombstones physically.
- An expected local revision prevents stale edits.
- Check active catalog and source claims under the same lock.
- A link move from a popup Page tab save writes both entries under the same lock. Each entry gets its next local revision. Replicate the entry that loses the link before the entry that gets it.
- A semantic no-op keeps the time and revision.
- Local revisions are safe integers. Fail when they are exhausted.

## Delete and Undo

Deletion stores the previous entry and the Undo deadline of [LIB-07](functionality.md#6-library-browsing) with the tombstone.
Undo checks that exact deletion revision and the deadline. It restores the previous data
and timestamps and allocates a new local revision. A conflicting active source or catalog
claim blocks the restore without data changes.

## Settings

Keep website settings outside the library database. The extension uses a separate settings collection. Key settings by category and Library or Catalog mode.
Use expected revisions for settings writes.

## Schemas and recovery

- Each collection has a versioned storage schema.
- Register the RxDB migration plugin. Give each collection an explicit migration strategy map.
- A schema change increases the version and adds a migration. Test that the migration keeps existing data.
- Support only the schema versions of public extension builds. The first public versions are in this table. Earlier versions existed only in development builds.

| Collection             | First public version | Current version |
| ---------------------- | -------------------- | --------------- |
| Entries                | 3                    | 6               |
| Synchronization issues | 4                    | 7               |
| Merge journals         | 5                    | 8               |
| Binding                | 1                    | 2               |
| Settings               | 0                    | 0               |
| Sent entries           | 0                    | 0               |

[Feature collections](#feature-collections) declare their versions in their feature spec.

- The migration from a first public version to the current version replaces each provider reference `{ namespace, entity, id, granularity, provenance }` with `{ source, id }`. It removes AniDB references. A TMDB ID keeps its kind, for example `tv/42`. It keeps all other data unchanged.
- The entry migration from version 4 to version 5 adds the snapshot field `posterUrlRu`. When `posterUrl` is not on the TMDB image origin, copy it into `posterUrlRu`. Otherwise set `posterUrlRu` to null. The next pull brings the server value. See [Posters](domain-contract.md#posters).
- Sync issues and merge journals contain the same snapshot. Apply the same rule in the sync issue migration from version 5 to version 6 and in the merge journal migration from version 6 to version 7.
- These migrations also add `descriptionSources` with the value null. Assumption: the design plan does not name this field in the migrations.
- The entry migration from version 5 to version 6 permits null `progress`. See [Episode progress](domain-contract.md#episode-progress). The field stays required. The migration keeps each stored value without change. It never writes null.
- Sync issues and merge journals contain entries, so they also permit null `progress`. Apply the same rule in the sync issue migration from version 6 to version 7 and in the merge journal migration from version 7 to version 8. Assumption: the plan names only the entry schema.
- The backup schema permits null `progress`. The field stays required.
- The binding migration from version 1 to version 2 adds `email` with the value null.
- The migration deletes a document of a development version. RxDB needs a strategy for each version, so each development version has a strategy that deletes the document. Do not validate these documents.
- Validate storage writes with build-time AJV standalone validators that work under the extension CSP. Bundle a validator for the current version and for each supported old version, because migration validates old documents.
- These validators are private to storage. They are not shared request parsers or client DTO validation.
- Check stored records against the same schemas before showing data.

Create empty storage only when no storage exists. When a read fails:

- keep all bytes;
- show the [load failure state](library-ui.md#load-failure-and-sign-in-states) with Refresh;
- never remove or recreate the database automatically.

## Backup and restore

Both clients export, validate and restore the local library offline. Use the
[backup rules](functionality.md#8-backup-and-restore).

- Validate the backup shape with a build-time AJV standalone validator from `backup.schema.json`. Keep it in the shared local storage package.
- Both clients then check links, timestamps and duplicate UUIDs, catalog IDs and links. Each issue reports the entry index.
- The preview uses the same counts and conflicts as the server preview. The confirmation binds the bound account or the device, the SHA-256 digest of the file and the local library revision.
- Restore runs under the write lock. It checks the binding, the digest and the revision again.
- Restore stores all changed rows in one merge journal document, then applies them. An interruption finishes the journal on the next locked operation.
- Rows get new local revisions: tombstones for removed entries first, then added and updated entries. An existing UUID keeps its `serverVersion`. A new UUID gets a null `serverVersion`.
- Ordinary replication then pushes the rows. The server sets versions, timestamps and snapshots again.
- Export and Restore are in the full-page Settings. The popup has no Settings.

## Replication

Replicate the `entries` collection with the RxDB 17.6.0 replication plugin.

- Transport handlers map wrapper documents to v1 entries. Local revision and Undo fields never reach the API.
- Wrapper documents keep RxDB `_deleted` false for retained records. `entry.deleted` maps to the API tombstone field `deleted`.
- The conflict equality function compares entry state. It ignores wrapper data.
- The client gets a new server version only from a pull. Thus a fast second edit can conflict with the earlier accepted push of the same device. If the server document has the same intent as the assumed master and only a different version, send the row again one time with the server document as the assumed master. Store rejected intent only when this second push also conflicts.
- Before a push carries an entry without a server version, record the entry in the sent entries collection. If this record fails, stop the push. Drop the deletion of an entry without a server version only when no push carried the entry. Then a deletion after a create with a lost reply still reaches the server. Clear the sent entries with the device library.

### Rejected intent

Before a conflict resolves to the server document, store any different editable or
deletion intent in a separate issue collection.

- The issue collection is a recovery log. It is not a mutation queue.
- A failed issue write prevents the resolution.
- A conflict without an owned server document becomes a local tombstone. Its original proposal stays available for editing and reapplication.
- A rejected row with a validation issue is stored as an issue of kind `validation`, with its problem path and message.
- Reapplication checks the current local revision and uses the current server identity and version. It never overwrites a newer edit.
- Issues stay until the user dismisses or reapplies them.

### Account binding

- Store one account binding and a reset generation in a separate collection.
- Only the bound account can replicate this library.
- The binding stores the account ID of the device library and the account email from [`/auth/me`](auth.md#session-endpoints). The email is display data only. It can be null.
- When the account of the binding signs in, update the stored email.
- These rules apply after a Google login and after a [shared sign-in](auth.md#shared-sign-in). A shared sign-in occurs only for an unbound library or a library of the same account, so it never causes an account conflict.
- When an account signs in on a device without a binding, store the binding at once, without a prompt. Replication then downloads the account entries and uploads the device entries. Server versions win conflicts. Rejected device edits stay for review.
- When the account of the binding signs in, continue replication without a prompt.
- On the website, follow [Website sign-out](#website-sign-out) when a different account signs in.
- In the extension only, when a different account signs in, pause replication. Show the account conflict in the [popup account strip](library-ui.md#popup-account) and in the full-page Settings, with two actions:
  - **Switch library**: replace the device entries with the account snapshot. Discard the local entries, pending edits, recovery issues and Undo state of the previous account. Do not upload data of the previous account.
  - **Merge data**: install the account snapshot and keep each active device entry as a new entry of the account, with a new entry ID and no server version. Replication uploads these entries. Discard deleted entries, recovery issues and Undo state of the previous account.

The following rules apply to the extension switch and merge actions only.

- Do not change the server library of the previous account.
- Download the server snapshot before a switch or merge changes device data. If the download fails, keep the device entries and the warning.
- Record the switch or merge before it starts. Complete an interrupted switch or merge before another device write.
- Start a new replication generation from the downloaded snapshot. Do not upload the downloaded rows as local edits.

On both platforms, apply these rules.

- After a restart with persistent storage, replication continues from RxDB metadata. Partial network results use retry-safe server writes.
- After the user confirms Delete all data and the server deletes the account, stop replication. On the website, complete [Website sign-out](#website-sign-out). In the extension, check the binding. Then delete the device entries, merge journals, recovery issues and the binding when the binding belongs to the deleted account. Keep the interface settings. If the binding belongs to another account, keep the device library.

### Worker bridge

This section applies to the extension. The privileged worker serializes allowed replication and library requests with
authentication. It checks the requested owner against the credential and never returns
tokens. Content scripts cannot call these operations.

### Website transport

The website sends the snapshot, pull and push requests directly to the API. It uses the
session cookies, the `X-Filecab-Owner` header and the CSRF header of the website. The
requested owner must be the account of the session. See [Session endpoints](auth.md#session-endpoints).

- A replication request does not read the account first. If the API returns 401, refresh the session one time. Repeat the request only when the refreshed session has the same owner. Otherwise, fail with an account change.
- The website and the extension map an HTTP failure to the same synchronization codes and diagnostics.

### Website first sign-in

When an account signs in on a website library without a binding:

1. Read the complete owner library with `GET /library`.
2. In one write, install the account entries, keep the guest entries and store the binding. The first pull starts at the revision of the snapshot.
3. Replication then uploads the guest entries. Server versions win conflicts, and rejected guest edits stay for review.

A guest entry has no server version. Remove an entry that has a server version but is not in the snapshot. Such an entry can only remain from an interrupted first sign-in.

Later starts show the local data at once and pull only the changes.

### Running replication

- Replicate while a library surface is open.
- Elect one synchronization surface with a Web Lock for each persistent database.
- Retry failures. Synchronize again on reconnect, on a periodic timer and on manual refresh.
- Keep pending state in the persistent database when a surface closes or the worker stops.
- Show active, error, suspended and reset states and the count of stored issues.
- In the extension, keep the same editor mounted during sign-out and status changes. Close the editor when the device library changes accounts. On the website, sign-out closes the editor, because it deletes the library.
- A finished server job that changes the library, such as a catalog match or a list sync import, starts a pull.

### History reset

`SYNC_RESET_REQUIRED` stops uploads and requires explicit reconciliation.

1. Store reset-in-progress before any entry changes. An interruption then requires a retry, not normal replication.
2. Store all local documents in a labeled reset recovery log.
3. Replace entries with a fresh, revision-bound server snapshot.
4. Mark local documents that are absent from the server as local tombstones. Do not push these tombstones.
5. Start a new metadata generation. Use the snapshot revision as the first pull checkpoint.

## Feature collections

A feature spec can add collections to the local database. The feature spec declares each collection, its platforms, its schema version and its synchronization. These general rules apply:

- A feature collection follows [Schemas and recovery](#schemas-and-recovery): a versioned schema, a migration strategy map and a storage validator.
- A feature collection is in the library database, so sign-out, an account switch, Delete all data and a session lock treat it as library data.
- A feature collection that the RxDB replication plugin does not replicate keeps each unsent write until the server acknowledges it.
- A guest library adopts feature data at sign-in only when the feature spec says so.

## Diagnostics

Replication keeps specific transport failures from the RxDB wrapped error events. It does
not replace them with a generic retry message.

The UI and worker logs can show only an allowed failure code, the operation, the HTTP
status, a validated correlation UUID and the RxDB error code. Never log native error
objects, request or response bodies, credentials or library documents.

Keep these failures separate: network or messaging, authentication, forbidden origin or
CSRF, missing API route, invalid document, body size and malformed success response.
A non-JSON HTTP failure keeps its HTTP status. It is not a network failure. Storage errors
include a safe RxDB code.

A new sync cycle can clear its previous error after progress. A wrapping error event must
not erase the specific cause. The worker recognizes reset-required codes with a local type
guard. The guard checks only the code. It does not claim that the complete error body is valid.

## Verification

Test popup and full-page concurrency in unpacked Chromium and concurrency of two website tabs. Test canceled and failed sign-out, blocked deletion, restart during deletion and a suspended tab that misses the event.
Test session expiry, same-owner recovery and a switch with pending edits. Test memory storage without Web Locks and guest login without data loss. Test restart durability, worker
suspension, account isolation, stale edits, no-ops and clearing, Undo expiry and recovery.
Test that null progress stays null through the migration, pull, push, backup export and restore, and that 0 stays 0.
