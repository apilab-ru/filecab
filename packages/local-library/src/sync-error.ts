import type { ApiErrorCode, SyncDiagnostic, SyncErrorCode } from '@filecab/contracts';
import { SYNC_DIAGNOSTIC_PREFIX } from './sync-diagnostics';

/** Carries safe retry/reset/account failure information without private server payloads. */
export class SyncError extends Error {
  readonly diagnostic: SyncDiagnostic;
  constructor(
    readonly code: ApiErrorCode | SyncErrorCode,
    diagnostic: Omit<SyncDiagnostic, 'code'> = {},
  ) {
    super(SYNC_DIAGNOSTIC_PREFIX + JSON.stringify({ ...diagnostic, code }));
    this.diagnostic = { ...diagnostic, code };
  }
}
