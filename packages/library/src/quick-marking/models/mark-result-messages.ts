import type { MessageKey } from '../../models/message-key';
import { MarkActionStatus } from '../session';

/** The message of each action result that changes nothing. */
export const MARK_RESULT_MESSAGE_KEYS = {
  [MarkActionStatus.Conflict]: 'quickMarkingPageConflict',
  [MarkActionStatus.Protected]: 'quickMarkingPageProtected',
  [MarkActionStatus.Failed]: 'quickMarkingPageSaveFailed',
} as const satisfies Partial<Record<MarkActionStatus, MessageKey>>;

/** Returns the message key of an action result, or null for a result that needs no message. */
export function markResultMessageKey(status: MarkActionStatus) {
  return status in MARK_RESULT_MESSAGE_KEYS
    ? MARK_RESULT_MESSAGE_KEYS[status as keyof typeof MARK_RESULT_MESSAGE_KEYS]
    : null;
}
