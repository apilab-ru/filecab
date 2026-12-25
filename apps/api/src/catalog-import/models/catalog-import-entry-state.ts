/** Tells the state of a title in the import queue. */
export enum CatalogImportEntryState {
  /** The job did not read the title yet. */
  Pending = 'pending',
  /** The title is stored in the catalog. It counts for the import limit of its kind. */
  Imported = 'imported',
  /** The title is out of scope. */
  Skipped = 'skipped',
  /** The provider no longer has the title. The job also adds this state for a stored title. */
  Missing = 'missing',
  /** The title could not be stored. The next operator import tries it again. */
  Failed = 'failed',
}
