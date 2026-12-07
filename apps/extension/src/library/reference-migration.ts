import type { ProviderReference } from '@filecab/contracts';

/** A provider reference of an earlier version, `{ namespace, entity, id, ... }`. */
interface StoredReference {
  namespace: string;
  entity: string;
  id: string;
}

/** Tells whether a value is a provider reference of an earlier version. */
function isStoredReference(value: unknown): value is StoredReference {
  return (
    typeof value === 'object' &&
    value !== null &&
    'namespace' in value &&
    'entity' in value &&
    'id' in value &&
    typeof value.namespace === 'string' &&
    typeof value.entity === 'string' &&
    typeof value.id === 'string'
  );
}

/**
 * Converts one reference of an earlier version. A TMDB ID keeps the kind, for example
 * `movie/603`. An AniDB reference is removed and gives null.
 */
function sourceReference(reference: StoredReference): ProviderReference | null {
  if (reference.namespace === 'anidb') return null;

  if (reference.namespace === 'tmdb')
    return { source: 'tmdb', id: `${reference.entity}/${reference.id}` };

  return { source: reference.namespace, id: reference.id };
}

/**
 * Returns a copy of a stored document in which each provider reference is `{ source, id }`, as
 * the API migration `source_references` does on the server.
 */
export function migrateSourceReferences<T>(document: T): T {
  if (Array.isArray(document)) return document.map((item) => migrateSourceReferences(item)) as T;

  if (typeof document !== 'object' || document === null) return document;

  const result: Record<string, unknown> = {};

  for (const [key, item] of Object.entries(document)) {
    if (key === 'references' && Array.isArray(item))
      result[key] = item.flatMap((reference: unknown) => {
        if (!isStoredReference(reference)) return [reference];

        return sourceReference(reference) ?? [];
      });
    else result[key] = migrateSourceReferences(item);
  }

  return result as T;
}
