// Bundled only into the test build, never imported by a product entrypoint.
export { LocalLibraryRepository } from '../../../apps/extension/src/library/repository';
export { exportRawLibrary } from './raw-library';
export {
  Category,
  Status,
  Locale,
  ApiErrorCode,
  SyncErrorCode,
} from '../../../packages/contracts/src/index';

export { startLibraryReplication } from '../../../apps/extension/src/library/replication';
export {
  clearDeviceLibrary,
  linkDevice,
  reconcileReset,
  switchAccount,
} from '../../../apps/extension/src/library/sync-session';
export { SyncError } from '../../../apps/extension/src/library/sync-transport';
export { readCollection } from '../../../apps/extension/src/library/database';
export { writeLegacyBinding } from '../../../apps/extension/scripts/legacy-binding-fixture';
export { writeLegacyEntry } from '../../../apps/extension/scripts/legacy-entry-fixture';
