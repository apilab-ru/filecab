/** A canonical lower-case UUID. Only such an ID can become a part of a file path. */
const CATALOG_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The extension of all stored files. The source format stays in the content type. */
const FILE_EXTENSION = '.jpg';

/** Tells whether a value is a canonical catalog ID. */
export function isCatalogId(value: string): boolean {
  return CATALOG_ID.test(value);
}

/** Reads the catalog ID of a stored file name, or returns null for another name. */
export function catalogIdOfFile(name: string): string | null {
  if (!name.endsWith(FILE_EXTENSION)) return null;

  const catalogId = name.slice(0, -FILE_EXTENSION.length);

  return isCatalogId(catalogId) ? catalogId : null;
}
