/**
 * Marks a local entry that a push request carried at least once, also a request without an
 * answer. The server may then have the entry before the device knows its server version.
 */
export interface LocalSentEntry {
  entryId: string;
}
