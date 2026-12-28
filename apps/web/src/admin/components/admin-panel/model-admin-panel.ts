import type { ComponentType } from 'react';
import { CacheSection } from '../cache-section/cache-section';
import { DescriptionsSection } from '../descriptions-section/descriptions-section';
import { EntriesSection } from '../entries-section/entries-section';
import { GenresSection } from '../genres-section/genres-section';
import { HistorySection } from '../history-section/history-section';
import { ImportsSection } from '../imports-section/imports-section';
import { OverviewSection } from '../overview-section/overview-section';
import { PostersSection } from '../posters-section/posters-section';
import { QuickMarkingSection } from '../quick-marking-section/quick-marking-section';
import { RefreshSection } from '../refresh-section/refresh-section';
import type { MessageKey } from '@filecab/library';

/** Supplies the signed-in operator account. */
export interface AdminPanelProps {
  ownerId: string;
}

/** One section of the panel with its route below `/admin`. */
export interface AdminSection {
  /** Empty for the first section. */
  path: string;
  label: MessageKey;
  Content: ComponentType;
}

export const ADMIN_SECTIONS = [
  { path: '', label: 'adminOverview', Content: OverviewSection },
  { path: 'imports', label: 'adminImports', Content: ImportsSection },
  { path: 'refresh', label: 'adminRefresh', Content: RefreshSection },
  { path: 'descriptions', label: 'adminDescriptions', Content: DescriptionsSection },
  { path: 'quick-marking', label: 'adminQuickMarking', Content: QuickMarkingSection },
  { path: 'history', label: 'adminHistory', Content: HistorySection },
  { path: 'posters', label: 'adminPosters', Content: PostersSection },
  { path: 'genres', label: 'adminGenres', Content: GenresSection },
  { path: 'entries', label: 'adminLibraryEntries', Content: EntriesSection },
  { path: 'cache', label: 'adminCache', Content: CacheSection },
] as const satisfies readonly AdminSection[];
