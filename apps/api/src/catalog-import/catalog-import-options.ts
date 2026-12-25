import type { ImportSource } from './model-import-source';

/** Configures the catalog import jobs and their scheduler. Null disables polling. */
export interface CatalogImportOptions {
  pollMs: number | null;
  /** Replaces the provider sources in tests. */
  sources?: ImportSource[];
}

/** Injects the provider sources of the catalog import jobs. */
export const CATALOG_IMPORT_SOURCES = Symbol('CATALOG_IMPORT_SOURCES');

/** Polls for import jobs every 5 seconds by default. */
export const DEFAULT_CATALOG_IMPORT_OPTIONS: CatalogImportOptions = { pollMs: 5000 };
