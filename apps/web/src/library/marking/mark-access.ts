import { LibraryNoticeKind, type LibraryNotice } from '@filecab/library';
import { MarkAccess } from '@filecab/library/quick-marking';

/** Maps each library notice to the reason why the device cannot mark. */
const NOTICE_ACCESS: Record<LibraryNoticeKind, MarkAccess> = {
  [LibraryNoticeKind.LoadFailed]: MarkAccess.Failed,
  [LibraryNoticeKind.SignedOut]: MarkAccess.SignedOut,
  [LibraryNoticeKind.Locked]: MarkAccess.SignedOut,
  [LibraryNoticeKind.OtherAccount]: MarkAccess.OtherAccount,
};

/** Tells whether the device can mark, from the state of the website library. */
export function markAccess({
  notice,
  ready,
  bound,
  accountFailed,
}: {
  notice: LibraryNotice | undefined;
  ready: boolean;
  bound: boolean;
  accountFailed: boolean;
}): MarkAccess {
  if (notice) return NOTICE_ACCESS[notice.kind];

  if (!ready) return MarkAccess.Loading;

  if (bound) return MarkAccess.Ready;

  // An unbound library without an account answer is not known to be a guest library.
  return accountFailed ? MarkAccess.Failed : MarkAccess.Guest;
}
