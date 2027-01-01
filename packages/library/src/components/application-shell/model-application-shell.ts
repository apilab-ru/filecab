import { IconName } from '@filecab/ui';
import { LibraryMode } from '../../models/library-mode';
import type { MessageKey } from '../../models/message-key';

/** The workspace screens of every full page, before the screens that a feature adds. */
export const FULL_SCREEN_MODES = [LibraryMode.Library, LibraryMode.Catalog];

export const NAV_ICONS = {
  library: IconName.Library,
  catalog: IconName.Search,
  settings: IconName.Settings,
  page: IconName.Library,
  search: IconName.Search,
  mark: IconName.Check,
};

/** The short label of the mobile tab bar and the long label of the sidebar of each mode. */
export const MODE_LABELS = {
  library: { short: 'library', long: 'library' },
  catalog: { short: 'catalog', long: 'catalog' },
  settings: { short: 'settings', long: 'settings' },
  page: { short: 'page', long: 'page' },
  search: { short: 'search', long: 'search' },
  mark: { short: 'quickMarkingPageTab', long: 'quickMarkingPageSidebar' },
} as const satisfies Record<LibraryMode, { short: MessageKey; long: MessageKey }>;
