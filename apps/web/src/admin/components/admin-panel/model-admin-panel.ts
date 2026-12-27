import type { ComponentType } from 'react';
import { DescriptionsSection } from '../descriptions-section/descriptions-section';
import { ImportsSection } from '../imports-section/imports-section';
import { OverviewSection } from '../overview-section/overview-section';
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
] as const satisfies readonly AdminSection[];
