import type { ExtensionStatus } from './models/extension';

const listeners = new Set<() => void>();

let status: ExtensionStatus = { installed: false, offerSignIn: false };

/** Shares the extension status with the pages and the authentication controls. */
export const extensionStatus = {
  getSnapshot: (): ExtensionStatus => status,
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);

    return () => {
      listeners.delete(listener);
    };
  },
  set: (next: ExtensionStatus): void => {
    if (next.installed === status.installed && next.offerSignIn === status.offerSignIn) return;

    status = next;
    listeners.forEach((listener) => listener());
  },
};
