import type { ApiErrorCode, SyncDiagnostic, SyncErrorCode } from '@filecab/contracts';

/** Carries the data of a successful replication request, or its safe failure code. */
export interface SyncReply<T = unknown> {
  data?: T;
  error?: ApiErrorCode | SyncErrorCode;
  diagnostic?: SyncDiagnostic;
}
