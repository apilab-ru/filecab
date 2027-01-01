import { LibraryNoticeKind, type LibraryNotice } from '@filecab/library';
import { MarkAccess } from '@filecab/library/quick-marking';
import type { LocalLibraryRepository } from '@filecab/local-library';
import { markAccess } from './mark-access';
import { useMarkDevice } from './use-mark-device';

/** The state of the website library that decides whether the device can mark. */
export interface MarkAccessInput {
  /** True while the marking screen is open. Only then the marking data opens. */
  open: boolean;
  notice: LibraryNotice | undefined;
  ready: boolean;
  repository: LocalLibraryRepository | null;
  /** The owner of a ready, bound library. Null for a guest library. */
  ownerId: string | null;
  bound: boolean;
  accountFailed: boolean;
  retryAccount: () => void;
}

/**
 * Returns the marking access, the marking data and the retry and switch actions of the marking
 * screen.
 */
export function useMarkAccess({
  open,
  notice,
  ready,
  repository,
  ownerId,
  bound,
  accountFailed,
  retryAccount,
}: MarkAccessInput) {
  const device = useMarkDevice(open ? repository : null, ownerId);
  let access = markAccess({ notice, ready, bound, accountFailed });
  let retry = notice?.kind === LibraryNoticeKind.LoadFailed ? notice.onRetry : undefined;

  if (access === MarkAccess.Ready && !device.data)
    access = device.failed ? MarkAccess.Failed : MarkAccess.Loading;

  if (device.failed) retry = device.retry;

  if (!bound && accountFailed) retry = retryAccount;

  return {
    access,
    data: device.data,
    retry,
    onSwitch: notice?.kind === LibraryNoticeKind.OtherAccount ? notice.onSwitch : undefined,
  };
}
