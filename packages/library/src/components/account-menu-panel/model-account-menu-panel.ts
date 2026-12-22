import type { SyncStatusRowProps } from '../sync-status-row/model-sync-status-row';

/** The content of the account menu. */
export interface AccountMenuPanelProps {
  id: string;
  username: string | null;
  email: string | null;
  sync: SyncStatusRowProps;
  /** The public library of the account. It is null without a username. */
  publicLibraryUrl: string | null;
  busy: boolean;
  onSignOut: () => void;
  /** Closes the menu after a selection. */
  onSelect: () => void;
}
