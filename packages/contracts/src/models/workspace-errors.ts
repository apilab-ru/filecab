import type { ValidationIssue } from './index';

/** Signals that a saved version changed, so the editor can offer to rebase onto the latest one. */
export class WorkspaceConflictError extends Error {
  constructor() {
    super('Workspace entry changed');
    this.name = 'WorkspaceConflictError';
  }
}

/** Reports backup errors with their entry index and field path. The library does not change. */
export class BackupValidationError extends Error {
  constructor(readonly issues: ValidationIssue[]) {
    super('Backup validation failed');
    this.name = 'BackupValidationError';
  }
}
