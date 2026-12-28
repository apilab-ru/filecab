import type { MarkDecisionKind } from './mark-decision-kind';
import type { MarkSubjectKind } from './mark-subject-kind';

/** One decision write changes at most 500 keys. */
export const MARK_DECISION_MAX_WRITE = 500;

/**
 * An owner keeps at most 20,000 private decisions. Clears do not count. A write over the limit
 * fails.
 */
export const MARK_DECISION_MAX_PER_OWNER = 20_000;

/** Identifies the subject of a private decision. */
export interface MarkDecisionKey {
  subjectKind: MarkSubjectKind;
  /** The catalog ID of a title, or the franchise key of a franchise. */
  subjectId: string;
}

/**
 * One current private decision of the owner. The server keeps a clear as a tombstone with its
 * modification time, but the list has only decisions.
 */
export interface MarkDecision extends MarkDecisionKey {
  decision: MarkDecisionKind;
  /** ISO modification time from the device. */
  updatedAt: string;
}

/** Lists the current private decisions. `GET /api/v1/library/mark-decisions`. */
export interface MarkDecisionList {
  schemaVersion: 1;
  decisions: MarkDecision[];
}

/**
 * Sets or clears one decision. A null decision clears it. A retry sends the same key and
 * modification time, so the server finds the duplicate. A write older than the stored modification
 * time, also of a clear, is stale.
 */
export interface MarkDecisionWrite extends MarkDecisionKey {
  decision: MarkDecisionKind | null;
  /** ISO modification time from the device. */
  updatedAt: string;
}

/** Writes up to 500 decisions. `POST /api/v1/library/mark-decisions`. */
export interface MarkDecisionWriteRequest {
  decisions: MarkDecisionWrite[];
}

/** Tells why the server did not apply one decision write. */
export enum MarkDecisionRejection {
  /** The owner has an active library entry of the title or of a member of the franchise. */
  ActiveEntry = 'active-entry',
  /** The server has a newer write of the key, also a clear. The newer write stays. */
  Stale = 'stale',
}

/** One decision write that the server did not apply. */
export interface MarkDecisionRejected extends MarkDecisionKey {
  reason: MarkDecisionRejection;
}

/** Returns the result of each key of a decision write. */
export interface MarkDecisionWriteResponse {
  schemaVersion: 1;
  /** The applied writes, also the duplicates of earlier writes. */
  accepted: MarkDecisionWrite[];
  rejected: MarkDecisionRejected[];
}
