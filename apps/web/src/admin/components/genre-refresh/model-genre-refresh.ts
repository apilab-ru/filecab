import type { Locale } from '@filecab/contracts';

/** Selects the genre list to refresh. */
export interface GenreRefreshProps {
  provider: string;
  locale: Locale;
}
