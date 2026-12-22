import type { Entry, Conflict, Checkpoint, ValidationIssue } from '@filecab/contracts';

/** Binds the fixed device library to exactly one owner and compatible metadata generation. */
export interface SyncBinding {
  key: 'device';
  ownerId: string;
  /** Account email from `/auth/me`, for display only; null when unknown. */
  email: string | null;
  generation: number;
  phase: 'linked' | 'reset-required' | 'resetting';
  initialCheckpoint: Checkpoint | null;
  /** Local revision of the last row installed from an account snapshot. */
  seedRevision?: number;
}

/** Retains rejected or pre-reset intent until explicit reapplication or dismissal. */
export interface SyncIssue {
  id: string;
  ownerId: string;
  proposed: Entry;
  conflict: Conflict;
  kind: 'conflict' | 'reset' | 'validation';
  problem?: ValidationIssue;
  recordedAt: string;
}
