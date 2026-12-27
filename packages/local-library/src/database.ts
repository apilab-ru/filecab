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
};

export type LocalDatabase = RxDatabase<Collections>;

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

/** Validates user collections without compiling code under the extension CSP. */
function validatedStorage<Internals, Options>(base: RxStorage<Internals, Options>) {
  const wrapped = wrappedValidateStorageFactory(
    validatorFor,
    'filecab-standalone',
  )({ storage: base });

  return {
    ...base,
    createStorageInstance: <T>(parameters: Parameters<typeof base.createStorageInstance<T>>[0]) =>
      ['entries', 'settings', 'binding', 'issues', 'merges'].includes(parameters.collectionName)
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
    });

    return database;
  } catch (error) {
    await database.close();
    throw error;
  }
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
}

/** Shares one connection per UI realm, including overlapping React StrictMode mounts. */
export async function openLocalDatabase(): Promise<LocalDatabase> {
  const name = LOCAL_DATABASE_NAME;

  return navigator.locks.request(`${name}:connection`, async () => {
    const existing = connections.get(name);

    if (existing) {
      existing.references += 1;

      return existing.database;
    }

    const database = await createLocalDatabase(name, getRxStorageDexie());
    connections.set(name, { database, references: 1 });

    return database;
  });
}

/** Releases a UI connection without racing an overlapping reopen or deleting saved data. */
export async function closeLocalDatabase(): Promise<void> {
  const name = LOCAL_DATABASE_NAME;

  await navigator.locks.request(`${name}:connection`, async () => {
    const existing = connections.get(name);

    if (!existing) return;

    existing.references -= 1;

    if (existing.references === 0) {
      await existing.database.close();
      connections.delete(name);
    }
  });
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
