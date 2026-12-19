import type { LocalLibraryRepository, LocalSnapshot } from '@filecab/local-library';

export interface DeviceSyncState {
  repository: LocalLibraryRepository;
  snapshot: LocalSnapshot;
}
