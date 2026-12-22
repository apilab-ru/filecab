import { useSyncExternalStore } from 'react';
import { extensionStatus } from './extension-status';
import type { ExtensionStatus } from './models/extension';

/** Reads what the last ping told the website about the extension. */
export function useExtensionStatus(): ExtensionStatus {
  return useSyncExternalStore(extensionStatus.subscribe, extensionStatus.getSnapshot);
}
