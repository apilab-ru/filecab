import type { MessageKey } from '@filecab/library';

/** The result of the copy of the install link. */
export enum CopyResult {
  Copied = 'copied',
  Failed = 'failed',
}

/** The message that announces each copy result. */
export const COPY_MESSAGES = {
  [CopyResult.Copied]: 'homeLinkCopied',
  [CopyResult.Failed]: 'homeLinkCopyFailed',
} as const satisfies Record<CopyResult, MessageKey>;
