import type { Backup, BackupComparison } from '@filecab/contracts';

export { BackupValidationError } from '@filecab/contracts';

/** Shows the effect of a restore and confirms that exact backup and library revision. */
export interface BackupRestorePreview {
  comparison: BackupComparison;
  /** Replaces the library. An empty backup needs `confirmEmpty`. */
  confirm(confirmEmpty: boolean): Promise<void>;
}

/** Exports and restores a platform library. Each platform validates the backup itself. */
export interface BackupRepository {
  exportBackup(): Promise<Backup>;
  previewRestore(text: string): Promise<BackupRestorePreview>;
}
