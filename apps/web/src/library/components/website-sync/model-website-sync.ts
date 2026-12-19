import type { LocalLibraryRepository, LocalSnapshot, SyncBinding } from '@filecab/local-library';

/** Supplies the open website library and the account that the session verified. */
export interface WebsiteSyncProps {
  repository: LocalLibraryRepository;
  snapshot: LocalSnapshot;
  binding: SyncBinding | null;
  /** The signed-in account, or null for a guest. */
  ownerId: string | null;
}
