import type { CatalogImportJobKind, CatalogImportPhase } from '@filecab/contracts';

/** Supplies the kind and the phase of an import job. */
export interface JobKindProps {
  kind: CatalogImportJobKind;
  phase: CatalogImportPhase | null;
}
