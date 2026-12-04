/** Names a state that replaces the library results. */
export enum LibraryNoticeKind {
  LoadFailed = 'loadFailed',
  SignedOut = 'signedOut',
}

/** Replaces the library results with a load failure or a sign-in prompt. */
export type LibraryNotice =
  { kind: LibraryNoticeKind.LoadFailed; onRetry(): void } | { kind: LibraryNoticeKind.SignedOut };
