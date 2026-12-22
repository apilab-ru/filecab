import {
  AccountDeletionError,
  AccountDeletionFailure,
  type AuthError,
  type AuthRepository,
  type AuthState,
} from '@filecab/library';
import { browser } from 'wxt/browser';
import type { AuthReply } from './worker';
import { AuthFailureCode, AuthStage, logAuthStage } from './diagnostics';
import { debugContext } from './connection';
import { publicLibraryRepository } from './public-library-repository';
import { listSyncRepository } from './list-sync-repository';
import { catalogMatchRepository } from './catalog-match-repository';

/** Maps safe worker failures into the shared error-reporting contract. */
function authError(reply: AuthReply): AuthError | null {
  if (!reply.error) return null;

  const debug = reply.debug;

  return {
    message: reply.error,
    diagnostic: reply.diagnostic,
    connectionDetails: debug
      ? [
          { label: 'Extension ID', value: debug.extensionId },
          { label: 'API', value: debug.apiOrigin },
          { label: 'Allowed origin needed', value: debug.extensionOrigin },
          { label: 'Extension callback', value: debug.redirectUrl },
        ]
      : undefined,
  };
}

/** Keeps privileged authentication in the worker and exposes only safe observable state. */
export class ExtensionAuthRepository implements AuthRepository {
  readonly publicLibrary = publicLibraryRepository;

  readonly listSync = listSyncRepository;
  readonly catalogMatch = catalogMatchRepository;

  private readonly listeners = new Set<() => void>();

  // Busy until the first status reply, so the UI does not show a signed-out account before it.
  private state: AuthState = { account: null, busy: true, error: null };

  getSnapshot = (): AuthState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);

    if (this.listeners.size === 1) {
      browser.runtime.onMessage.addListener(this.changed);
      void this.run('auth.status');
    }

    return () => {
      this.listeners.delete(listener);

      if (!this.listeners.size) browser.runtime.onMessage.removeListener(this.changed);
    };
  };

  signIn = (): Promise<void> => this.run('auth.signIn');

  signOut = (): Promise<void> => this.run('auth.logout');

  signOutAll = (): Promise<void> => this.run('auth.logoutAll');

  deleteAccount = async (): Promise<void> => {
    const ownerId = this.state.account?.ownerId;

    if (!ownerId) throw new AccountDeletionError(AccountDeletionFailure.Server);

    await this.run('auth.deleteAccount');

    if (this.state.error) throw new AccountDeletionError(AccountDeletionFailure.Server);

    this.update({ ...this.state, busy: true });
    try {
      // Load the local storage only for this rare operation.
      const { clearDeviceLibrary, closeLocalDatabase, openLocalDatabase } =
        await import('@filecab/local-library');
      const database = await openLocalDatabase();
      try {
        await clearDeviceLibrary(database, ownerId);
      } finally {
        await closeLocalDatabase();
      }
    } catch {
      throw new AccountDeletionError(AccountDeletionFailure.Device);
    } finally {
      this.update({ ...this.state, busy: false });
    }
  };

  private changed = (message: unknown): void => {
    if (
      typeof message === 'object' &&
      message !== null &&
      'action' in message &&
      message.action === 'auth.changed'
    )
      void this.run('auth.status');
  };

  private update(state: AuthState): void {
    this.state = state;
    this.listeners.forEach((listener) => listener());
  }

  private async run(action: string): Promise<void> {
    this.update({ ...this.state, busy: true });
    try {
      const reply = (await browser.runtime.sendMessage({ action })) as AuthReply | undefined;

      if (!reply) throw new Error('Missing worker response');

      this.update({ account: reply.account, busy: true, error: authError(reply) });
    } catch {
      const diagnostic = { stage: AuthStage.Messaging, code: AuthFailureCode.WorkerUnavailable };
      logAuthStage(AuthStage.Messaging, 'failed', diagnostic);
      this.update({
        account: null,
        busy: true,
        error: authError({
          account: null,
          error:
            'The extension worker did not reply. Reload the extension and inspect its service worker console.',
          diagnostic,
          debug: debugContext(),
        }),
      });
    } finally {
      this.update({ ...this.state, busy: false });
    }
  }
}

export const authRepository = new ExtensionAuthRepository();
