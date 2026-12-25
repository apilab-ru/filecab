import {
  DescriptionSourceKey,
  type DescriptionSource,
  type DisplayText,
  type Locale,
  type Snapshot,
} from '@filecab/contracts';
import type {
  DescriptionSourceLabelKey,
  DescriptionSourceLine,
} from '../models/description-source-line';

/** Maps the description sources that have a source line to the label of that line. */
const SOURCE_LABEL_KEYS: Partial<Record<string, DescriptionSourceLabelKey>> = {
  [DescriptionSourceKey.Wikipedia]: 'descriptionSourceWikipedia',
  [DescriptionSourceKey.MachineTranslation]: 'descriptionSourceMachineTranslation',
};

/**
 * Finds the source of the description that is shown. The language of the shown text decides the
 * source, so a fallback to the other language uses the source of that language. Older snapshots
 * have no `descriptionSources`, which counts as none.
 */
export function descriptionSourceFor(
  snapshot: Snapshot,
  description: DisplayText,
): DescriptionSource | null {
  if (description.origin !== 'catalog' || !description.language) return null;

  const sources = snapshot.descriptionSources ?? null;

  return sources?.[description.language as Locale] ?? null;
}

/**
 * Builds the source line of a description source. A provider source or a missing source has no
 * line.
 */
export function descriptionSourceLine(
  source: DescriptionSource | null,
): DescriptionSourceLine | null {
  if (!source) return null;

  const labelKey = SOURCE_LABEL_KEYS[source.source];

  if (!labelKey) return null;

  return { labelKey, href: httpsUrlOrNull(source.url) };
}

/** Returns the normalized URL when it parses and uses HTTPS, or null for any other value. */
export function httpsUrlOrNull(value: string | undefined): string | null {
  if (!value) return null;

  try {
    const url = new URL(value);

    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}
