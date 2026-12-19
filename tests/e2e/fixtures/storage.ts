// Bundled only into the test build, never imported by a product entrypoint.
export {
  LocalLibraryRepository,
  SyncError,
  clearDeviceLibrary,
  linkDevice,
  readCollection,
} from '../../../packages/local-library/src/index';
export { exportRawLibrary } from './raw-library';
export {
  Category,
  Status,
  Locale,
  ApiErrorCode,
  SyncErrorCode,
} from '../../../packages/contracts/src/index';

export {
  reconcileReset,
  startLibraryReplication,
  switchAccount,
} from '../../../apps/extension/src/library/extension-sync';
export { writeLinkedBinding } from '../../../packages/local-library/scripts/linked-binding-fixture';
export { writeLegacyEntry } from '../../../packages/local-library/scripts/legacy-entry-fixture';
