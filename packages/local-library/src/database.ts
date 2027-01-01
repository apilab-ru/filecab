import {
  addRxPlugin,
  createRxDatabase,
  prepareQuery,
  normalizeMangoQuery,
  type RxCollection,
  type RxStorage,
  type RxDatabase,
  type RxJsonSchema,
  type RxValidationError,
  removeRxDatabase,
  wrappedValidateStorageFactory,
} from 'rxdb/plugins/core';
import { getRxStorageDexie } from 'rxdb/plugins/storage-dexie';
import { RxDBMigrationSchemaPlugin } from 'rxdb/plugins/migration-schema';
import type { Category, Entry, Locale, Status } from '@filecab/contracts';
import mergeSchema from './merge.schema.json';
import type { LocalMergeJournal } from './models/local-merge-journal';
import entrySchema from './entry.schema.json';
import settingsSchema from './settings.schema.json';
import bindingSchema from './binding.schema.json';
import issueSchema from './issue.schema.json';
import markDecisionSchema from './mark-decision.schema.json';
import markSessionSchema from './mark-session.schema.json';
import sentEntrySchema from './sent-entry.schema.json';
import type { LocalSentEntry } from './models/local-sent-entry';
import type { LocalMarkDecision } from './models/local-mark-decision';
import type { LocalMarkSession } from './models/local-mark-session';
import type { SyncBinding, SyncIssue } from './models/sync-models';
import { libraryConflictHandler } from './sync-recovery';
import { validatorBySchema } from './generated-validators.mjs';
import { migrateSourceReferences } from './reference-migration';
import { migratePosterLinks } from './snapshot-migration';

/** Stores a single durable entry mutation and its recoverable deletion state. */
export interface LocalEntry {
  entryId: string;
  entry: Entry;
  localRevision: number;
  localUpdatedAt: number;
  undoBefore: Entry | null;
  undoUntil: number | null;
}

/** Keeps interface preferences independent of portable library data. */
export interface Preferences {
  query: string;
  sort: 'updated' | 'title';
  pageSize: number;
  status: Status | null;
  locale: Locale;
}

/** Scopes preferences to a category and library/catalog mode. */
export interface LocalSettings {
  key: string;
  category: Category;
  mode: 'library' | 'catalog';
  revision: number;
  preferences: Preferences;
}

type Collections = {
  entries: RxCollection<LocalEntry>;
  merges: RxCollection<LocalMergeJournal>;
  settings: RxCollection<LocalSettings>;
  binding: RxCollection<SyncBinding>;
  issues: RxCollection<SyncIssue>;
  sentEntries: RxCollection<LocalSentEntry>;
};

export type LocalDatabase = RxDatabase<Collections>;

/**
 * Feature collections of the website only. The extension never opens them. See
 * specs/quick-marking.md#private-outcomes-and-local-state.
 */
type WebsiteCollections = {
  markDecisions: RxCollection<LocalMarkDecision>;
  markSessions: RxCollection<LocalMarkSession>;
};

/** The local database of the website, with its feature collections. */
export type WebsiteLocalDatabase = RxDatabase<Collections & WebsiteCollections>;

/** Databases whose website collections passed the record check. */
const checkedWebsiteDatabases = new WeakSet<WebsiteLocalDatabase>();

/** The collections that the storage validators check. */
const VALIDATED_COLLECTIONS = [
  'entries',
  'settings',
  'binding',
  'issues',
  'merges',
  'sentEntries',
  'markDecisions',
  'markSessions',
];

addRxPlugin(RxDBMigrationSchemaPlugin);

const connections = new Map<string, { database: LocalDatabase; references: number }>();

/** Uses one device-local library independently of the authenticated account. */
export const LOCAL_DATABASE_NAME = 'filecab-local';

/**
 * The first schema version of each collection in a public extension build, by schema title.
 * Earlier versions existed only in development builds.
 */
const FIRST_PUBLIC_VERSIONS: Record<string, number> = {
  [entrySchema.title]: 3,
  [issueSchema.title]: 4,
  [mergeSchema.title]: 5,
  [bindingSchema.title]: 1,
};

/** Looks up a bundled validator compiled from this version's full RxDB storage schema. */
function validatorFor(schema: { title?: string; version: number }) {
  const validate = validatorBySchema[`${schema.title}/${schema.version}`];

  // Migration only deletes the documents of a development version, so they are not validated.
  if (!validate && schema.version < (FIRST_PUBLIC_VERSIONS[schema.title ?? ''] ?? 0))
    return () => [];

  if (!validate) throw new Error('Unsupported local storage schema');

  return (data: unknown) =>
    validate(data)
      ? []
      : ((validate.errors ?? [{ message: 'Invalid stored record' }]) as RxValidationError[]);
}

/**
 * Returns migration strategies that delete the documents of the development versions of a
 * collection. RxDB needs a strategy for each version, but no public build stored such documents.
 */
function dropDevelopmentVersions(schema: { title: string }): Record<number, () => null> {
  const first = FIRST_PUBLIC_VERSIONS[schema.title] ?? 0;

  return Object.fromEntries(Array.from({ length: first }, (_, index) => [index + 1, () => null]));
}

/** Adds the account email to a binding of schema 1. The next sign-in of the account fills it. */
function addBindingEmail(binding: Omit<SyncBinding, 'email'>): SyncBinding {
  return { ...binding, email: null };
}

/**
 * Keeps a stored document without change. The new schema version only permits null `progress`,
 * so each stored value stays valid. The migration never writes null.
 */
function keepStoredProgress<T>(document: T): T {
  return document;
}

/**
 * Adds the send state to a decision of schema 0. A pending write may have reached the server, so
 * it counts as sent and cannot be discarded. Its acknowledged value is unknown until the next read.
 */
function addDecisionSendState(
  decision: Omit<LocalMarkDecision, 'sent' | 'acknowledged' | 'replacedSent'>,
): LocalMarkDecision {
  return { ...decision, sent: true, acknowledged: null, replacedSent: null };
}

/** Validates user collections without compiling code under the extension CSP. */
function validatedStorage<Internals, Options>(base: RxStorage<Internals, Options>) {
  const wrapped = wrappedValidateStorageFactory(
    validatorFor,
    'filecab-standalone',
  )({ storage: base });

  return {
    ...base,
    createStorageInstance: <T>(parameters: Parameters<typeof base.createStorageInstance<T>>[0]) =>
      VALIDATED_COLLECTIONS.includes(parameters.collectionName)
        ? wrapped.createStorageInstance(parameters)
        : base.createStorageInstance(parameters),
  };
}

/**
 * Creates versioned local storage; callers handle failure without deleting existing bytes. Surfaces
 * use `openLocalDatabase`. Tests pass another storage to run the migrations without IndexedDB.
 */
export async function createLocalDatabase<Internals, Options>(
  name: string,
  rxStorage: RxStorage<Internals, Options>,
): Promise<LocalDatabase> {
  const database = await createRxDatabase<Collections>({
    name,
    storage: validatedStorage(rxStorage),
    multiInstance: true,
    eventReduce: true,
  });
  try {
    await database.addCollections({
      merges: {
        schema: mergeSchema as RxJsonSchema<LocalMergeJournal>,
        migrationStrategies: {
          ...dropDevelopmentVersions(mergeSchema),
          6: migrateSourceReferences,
          7: migratePosterLinks,
          8: keepStoredProgress,
        },
      },
      entries: {
        schema: entrySchema as RxJsonSchema<LocalEntry>,
        migrationStrategies: {
          ...dropDevelopmentVersions(entrySchema),
          4: migrateSourceReferences,
          5: migratePosterLinks,
          6: keepStoredProgress,
        },
        conflictHandler: libraryConflictHandler(() => database),
      },
      binding: {
        schema: bindingSchema as RxJsonSchema<SyncBinding>,
        migrationStrategies: {
          ...dropDevelopmentVersions(bindingSchema),
          2: addBindingEmail,
        },
      },
      issues: {
        schema: issueSchema as RxJsonSchema<SyncIssue>,
        migrationStrategies: {
          ...dropDevelopmentVersions(issueSchema),
          5: migrateSourceReferences,
          6: migratePosterLinks,
          7: keepStoredProgress,
        },
      },
      settings: { schema: settingsSchema as RxJsonSchema<LocalSettings>, migrationStrategies: {} },
      sentEntries: {
        schema: sentEntrySchema as RxJsonSchema<LocalSentEntry>,
        migrationStrategies: {},
      },
    });

    return database;
  } catch (error) {
    await database.close();
    throw error;
  }
}

/**
 * Adds the website feature collections to an open database when they are absent, and checks their
 * stored records until a check passes. The library reads never read them, so a bad record fails
 * only this call.
 * The decision migration from schema 0 to 1 adds the send state.
 */
export async function addWebsiteCollections(
  opened: LocalDatabase | WebsiteLocalDatabase,
): Promise<WebsiteLocalDatabase> {
  const database = opened as LocalDatabase;
  const present = database.collections as Collections & Partial<WebsiteCollections>;
  const missing = {
    ...(present.markDecisions
      ? {}
      : {
          markDecisions: {
            schema: markDecisionSchema as RxJsonSchema<LocalMarkDecision>,
            migrationStrategies: { 1: addDecisionSendState },
          },
        }),
    ...(present.markSessions
      ? {}
      : {
          markSessions: {
            schema: markSessionSchema as RxJsonSchema<LocalMarkSession>,
            migrationStrategies: {},
          },
        }),
  };

  if (Object.keys(missing).length) await database.addCollections(missing);

  const website = database as unknown as WebsiteLocalDatabase;

  // A failed check leaves the database out of the set, so each retry checks the records again.
  if (!checkedWebsiteDatabases.has(website)) {
    await readCollection(website.markDecisions);
    await readCollection(website.markSessions);
    checkedWebsiteDatabases.add(website);
  }

  return website;
}

/**
 * Opens the shared local database of the website with its feature collections. The setup holds the
 * connection lock, so a deletion waits for it.
 */
export async function openWebsiteLocalDatabase(): Promise<WebsiteLocalDatabase> {
  const name = LOCAL_DATABASE_NAME;

  return navigator.locks.request(`${name}:connection`, async () => {
    const database = await acquireConnection(name);
    try {
      return await addWebsiteCollections(database);
    } catch (error) {
      await releaseConnection(name);
      throw error;
    }
  });
}

/** Reads committed storage directly, without waiting for another surface's broadcast cache. */
export async function readCollection<T>(collection: RxCollection<T>): Promise<T[]> {
  const schema = collection.schema.jsonSchema;
  const result = await collection.storageInstance.query(
    prepareQuery(schema, normalizeMangoQuery(schema, { selector: {} })),
  );

  return result.documents
    .filter((record) => !record._deleted)
    .map((record) => decodeStoredRecord<T>(schema, record));
}

/** Checks every persisted collection before exposing a local library. */
export async function assertStoredRecords(database: LocalDatabase): Promise<void> {
  await readCollection(database.merges);
  await readCollection(database.entries);
  await readCollection(database.settings);
  await readCollection(database.binding);
  await readCollection(database.issues);
  await readCollection(database.sentEntries);
}

/** Shares one connection per UI realm, including overlapping React StrictMode mounts. */
export async function openLocalDatabase(): Promise<LocalDatabase> {
  const name = LOCAL_DATABASE_NAME;

  return navigator.locks.request(`${name}:connection`, () => acquireConnection(name));
}

/** Opens the connection of this realm or adds a reference to it. The caller holds the lock. */
async function acquireConnection(name: string): Promise<LocalDatabase> {
  const existing = connections.get(name);

  if (existing) {
    existing.references += 1;

    return existing.database;
  }

  const database = await createLocalDatabase(name, getRxStorageDexie());
  connections.set(name, { database, references: 1 });

  return database;
}

/** Releases a UI connection without racing an overlapping reopen or deleting saved data. */
export async function closeLocalDatabase(): Promise<void> {
  const name = LOCAL_DATABASE_NAME;

  await navigator.locks.request(`${name}:connection`, () => releaseConnection(name));
}

/** Removes one reference and closes the connection after the last one. The caller holds the lock. */
async function releaseConnection(name: string): Promise<void> {
  const existing = connections.get(name);

  if (!existing) return;

  existing.references -= 1;

  if (existing.references === 0) {
    await existing.database.close();
    connections.delete(name);
  }
}

/**
 * Deletes the local database, including replication metadata, recovery issues and journals.
 * Closes the connection of this realm first. IndexedDB waits until other tabs close theirs.
 */
export async function deleteLocalDatabase(): Promise<void> {
  const name = LOCAL_DATABASE_NAME;

  await navigator.locks.request(`${name}:connection`, async () => {
    const existing = connections.get(name);

    if (existing) {
      connections.delete(name);
      await existing.database.close();
    }

    await removeRxDatabase(name, getRxStorageDexie());
  });
}

/** Validates and copies stored records without carrying RxDB internal fields into writes. */
function decodeStoredRecord<T>(schema: { title?: string; version: number }, record: object): T {
  if (validatorFor(schema)(record).length) throw new Error('Local storage record is unreadable');

  return structuredClone(
    Object.fromEntries(Object.entries(record).filter(([key]) => !key.startsWith('_'))),
  ) as T;
}
