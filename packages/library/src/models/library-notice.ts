/** Names a state that replaces the library results. */
export enum LibraryNoticeKind {
  LoadFailed = 'loadFailed',
  SignedOut = 'signedOut',
  /** The session of the library owner has ended. The library stays on the device. */
  Locked = 'locked',
  /** Another account is signed in. A switch deletes the library on the device. */
  OtherAccount = 'otherAccount',
}

/** Replaces the library results with a load failure, a sign-in prompt or a locked library. */
export type LibraryNotice =
  | { kind: LibraryNoticeKind.LoadFailed; onRetry(): void }
  | { kind: LibraryNoticeKind.SignedOut }
  | { kind: LibraryNoticeKind.Locked; onExtensionSignIn?(): void }
  | { kind: LibraryNoticeKind.OtherAccount; onSwitch(): void };
