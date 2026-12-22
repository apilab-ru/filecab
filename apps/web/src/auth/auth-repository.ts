import {
  AccountDeletionError,
  AccountDeletionFailure,
  type AuthRepository,
  type AuthState,
} from '@filecab/library';
import { QueryObserver } from '@tanstack/react-query';
import { currentAccount, deleteAccount, login, logout, queryClient } from './session';
import { publicLibraryRepository } from './public-library-repository';
import { listSyncRepository } from './list-sync-repository';
import { catalogMatchRepository } from './catalog-match-repository';
import { extensionStatus } from '../shared-sign-in/extension-status';
import { signInWithExtension } from '../shared-sign-in/website-link';

const SERVICE_ERROR = 'Account service unavailable. Please retry.';

/** Adapts the shared account query and cookie-session operations for shared controls. */
export class WebsiteAuthRepository implements AuthRepository {
  readonly publicLibrary = publicLibraryRepository;

  readonly listSync = listSyncRepository;
  readonly catalogMatch = catalogMatchRepository;

  private readonly observer = new QueryObserver(queryClient, {
    queryKey: ['account'],
    queryFn: ({ signal }) => currentAccount(signal),
  });

  private readonly listeners = new Set<() => void>();

  private unsubscribeAccount?: () => void;

  private unsubscribeExtension?: () => void;

  private failure = '';

  private state: AuthState = {
    account: this.observer.getCurrentResult().data ?? null,
    busy: false,
    error: null,
  };

  getSnapshot = (): AuthState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);

    if (this.listeners.size === 1) {
      this.unsubscribeAccount = this.observer.subscribe(() => this.update());
      this.unsubscribeExtension = extensionStatus.subscribe(() => this.update());
      this.update();
    }

    return () => {
      this.listeners.delete(listener);

      if (!this.listeners.size) {
        this.unsubscribeAccount?.();
        this.unsubscribeAccount = undefined;
        this.unsubscribeExtension?.();
        this.unsubscribeExtension = undefined;
      }
    };
  };

  signIn = (): Promise<void> => this.run(login);

  signInWithExtension = (): Promise<void> => this.run(signInWithExtension);

  signOut = (): Promise<void> => this.run(() => logout());

  signOutAll = (): Promise<void> => this.run(() => logout(true));

  deleteAccount = async (): Promise<void> => {
    this.state = { ...this.state, busy: true };
    this.failure = '';
    this.update();
    try {
      await deleteAccount();
    } catch {
      throw new AccountDeletionError(AccountDeletionFailure.Server);
    } finally {
      this.state = { ...this.state, busy: false };
      this.update();
    }
  };

  private update(): void {
    const result = this.observer.getCurrentResult();
    const message = this.failure || (result.error ? SERVICE_ERROR : '');
    this.state = {
      ...this.state,
      account: result.data ?? null,
      extensionSignIn: !result.data && extensionStatus.getSnapshot().offerSignIn,
      error: message ? { message } : null,
    };
    this.listeners.forEach((listener) => listener());
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.state = { ...this.state, busy: true };
    this.failure = '';
    this.update();
    try {
      await action();
    } catch {
      this.failure = SERVICE_ERROR;
    } finally {
      this.state = { ...this.state, busy: false };
      this.update();
    }
  }
}

export const authRepository = new WebsiteAuthRepository();
