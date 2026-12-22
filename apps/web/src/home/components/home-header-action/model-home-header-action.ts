import type { AccountInfo } from '@filecab/contracts';

/** The facts that select the action at the end of the home header. */
export interface HomeHeaderActionProps {
  account: AccountInfo | null;
  /** The extension replied to the ping. */
  installed: boolean;
}
