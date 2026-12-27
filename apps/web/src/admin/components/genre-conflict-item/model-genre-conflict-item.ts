import type { Genre, GenreMappingConflict } from '@filecab/contracts';
import type { MessageKey } from '@filecab/library';

/** Supplies one open conflict and reports its change. */
export interface GenreConflictItemProps {
  conflict: GenreMappingConflict;
  genres: Genre[];
  onChanged: (entriesStale: boolean) => void;
}

export const REASON_LABELS = {
  'target-missing': 'adminReasonTargetMissing',
  'mapping-change': 'adminReasonMappingChange',
} as const satisfies Record<GenreMappingConflict['reason'], MessageKey>;
