/** Names why the titles did not load. */
export enum MarkRetryKind {
  /** The load failed. */
  Failed = 'failed',
  /** The next titles need a connection. */
  Offline = 'offline',
}

/** Configures the message that takes the place of the titles until a retry. */
export interface MarkRetryNoticeProps {
  kind: MarkRetryKind;
  onRetry: () => void;
}
