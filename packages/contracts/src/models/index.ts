import type { ApiErrorCode } from './api-error-code';
import type { Category } from './category';
import type { ConflictReason } from './conflict-reason';
import type { Format } from './format';
import type { Granularity } from './granularity';
import type { LibraryQuery } from './library-query';
import type { Locale } from './locale';
import type { Status } from './status';

/** JSON-compatible contract v1. IDs, timestamps, versions and cursors use plain strings. */
export const CONTRACT_VERSION = 1 as const;

/** Records where metadata came from and whether it was verified. */
export interface Provenance {
  source: string;
  retrievedAt: string;
  verified: boolean;
}

/**
 * Holds one title for each language code, for example
 * `{ en: 'Attack on Titan OAD', ru: 'Атака титанов OVA', 'ja-Latn': 'Shingeki no Kyojin OAD' }`.
 */
export type Titles = Record<string, string>;

/** Holds one description for each app locale, for example `{ ru: 'Описание', en: 'Description' }`. */
export type Descriptions = Partial<Record<Locale, string>>;

/** Where the description of one language came from. See specs/domain-contract.md#description-sources. */
export interface DescriptionSource {
  /** A catalog provider key, or a DescriptionSourceKey value. */
  source: string;
  /** The absolute HTTPS URL of the source page. Required for `wikipedia`. */
  url?: string;
}

/**
 * Holds the source of each description language. A description without an entry has the source
 * of the catalog provider.
 */
export type DescriptionSources = Partial<Record<Locale, DescriptionSource>>;

/**
 * Identifies a record of a provider, for example `{ source: 'myanimelist', id: '123' }`. The
 * source is a lowercase key. A TMDB ID includes the kind: `movie/603` or `tv/1399`.
 */
export interface ProviderReference {
  source: string;
  id: string;
}

/** Identifies a list record within a remote provider account. */
export interface RemoteListIdentity {
  provider: string;
  accountId: string;
  entity: string;
  recordId: string;
}

/** Holds the label of a genre in each known language, for example `{ ru: 'Драма', en: 'Drama' }`. */
export type GenreLabels = Partial<Record<Locale, string>>;

/** Provides a stable genre identity with localized labels. The genre list API returns it. */
export interface Genre {
  genreId: string;
  key: string;
  labels: GenreLabels;
  categories?: Category[];
}

/** Keeps a provider score separate from the user rating. */
export interface ProviderRating {
  value: number;
  scale: number;
  provenance: Provenance;
}

/** Retains catalog metadata for display without a provider request. */
export interface Snapshot {
  titles: Titles;
  descriptions: Descriptions;
  /** Sources of the descriptions, or null when all come from the catalog provider. */
  descriptionSources: DescriptionSources | null;
  /** Global poster link: a TMDB image URL, a Kinopoisk URL or a stored file path. */
  posterUrl: string | null;
  /** Poster link that works in Russia: a Kinopoisk URL or a stored file path. */
  posterUrlRu: string | null;
  year: number | null;
  /** Internal genre keys, for example `adventure`. The genre list API supplies their labels. */
  genres: string[];
  format: Format | null;
  episodeCount: number | null;
  availableEpisodeCount: number | null;
  providerRatings: ProviderRating[];
  references: ProviderReference[];
}

/** Preserves a viewing URL alongside its versioned normalized form. */
export interface Source {
  originalUrl: string;
  normalizedUrl: string;
  policyVersion: 'generic-v1';
}

/** Stores a library item with user fields, metadata and synchronization state. */
export interface Entry {
  schemaVersion: 1;
  readonly entryId: string;
  catalogId: string | null;
  category: Category;
  userTitle: string;
  status: Status | null;
  rating: number;
  /** The count of watched episodes. Null means unknown progress and differs from 0. */
  progress: number | null;
  comment: string;
  sources: Source[];
  snapshot: Snapshot;
  readonly createdAt: string;
  updatedAt: string;
  serverVersion: string | null;
  deleted: boolean;
}

export type ServerEntry = Entry & { serverVersion: string };

/**
 * An entry without the catalog snapshot. An entry with a catalog link has no `snapshot`: its
 * catalog item supplies it. An entry without a catalog link keeps its snapshot. Mutation
 * responses and replication pushes use it.
 */
export type CompactEntry = Omit<Entry, 'snapshot'> & { snapshot?: Snapshot };

/** A compact entry that the server stored. */
export type CompactServerEntry = CompactEntry & { serverVersion: string };

/** Allows ordinary user edits without changing identity or catalog metadata. */
export interface EntryPatch {
  category?: Category;
  userTitle?: string;
  status?: Status | null;
  rating?: number;
  /** Null sets unknown progress. */
  progress?: number | null;
  comment?: string;
  /**
   * The viewing link, at most one. A create can set it. An update can only remove it, with `[]`,
   * or repeat the current value.
   */
  sourceUrls?: string[];
}

/** Represents a catalog item independently of an owner library. */
export interface CatalogRecord {
  schemaVersion: 1;
  catalogId: string;
  category: Category;
  granularity: Granularity;
  snapshot: Snapshot;
  /**
   * Other names that the provider knows for the title. The catalog item keeps them outside the
   * snapshot. Only the server uses them, for an exact match. API responses do not include them.
   */
  alternativeTitles?: string[];
}

export type CatalogLookup =
  | { kind: 'internal'; catalogId: string; locale: Locale }
  | { kind: 'provider'; reference: ProviderReference; locale: Locale };

/** Specifies a provider search and its presentation locale. */
export interface CatalogSearchRequest {
  category: Category;
  provider?: string;
  query: string;
  locale: Locale;
  page: number;
  pageSize: number;
  filters?: Record<string, string | number | boolean>;
  order?: string;
}

/** Returns a catalog page with continuation and an optional exact total. */
export interface CatalogSearchResponse {
  schemaVersion: 1;
  locale: Locale;
  page: number;
  results: CatalogRecord[];
  hasMore: boolean;
  total?: number;
  limitation?: 'none' | 'lookahead-exhausted' | 'unsupported-filter' | 'upstream-unavailable';
  stale?: boolean;
  cachedAt?: string;
}

/** Describes an operation and filters that an enabled catalog provider supports. */
export interface CatalogProviderCapability {
  provider: string;
  categories: Category[];
  operations: ('search' | 'details' | 'resolve-reference' | 'genres')[];
  filters: string[];
  ordering: string[];
  browse?: boolean;
  searchFilters?: string[];
  searchOrdering?: string[];
  referenceSources: string[];
  languages: Locale[];
}

/** Reports deployment defaults and only capabilities supplied by active adapters. */
export interface CatalogCapabilities {
  schemaVersion: 1;
  defaults: Record<Category, string>;
  providers: CatalogProviderCapability[];
}

/** Describes why a normalized search cannot promise ordinary continuation. */
export interface CatalogContinuation {
  hasMore: boolean;
  upstreamPosition: string | null;
  limitation: 'none' | 'lookahead-exhausted' | 'unsupported-filter' | 'upstream-unavailable';
}

/** Returns all public genres with their Russian and English labels. */
export interface GenreResponse {
  schemaVersion: 1;
  genres: Genre[];
}

/** Describes a provider mapping and its verification state. */
export interface GenreMappingReview {
  provider: string;
  externalId: string;
  genreId: string;
  labels: GenreLabels;
  provenance: Provenance;
  verified: boolean;
}

/** Preserves a contradictory or unresolved provider genre crosswalk claim. */
export interface GenreMappingConflict {
  conflictId: string;
  provider: string;
  externalId: string;
  currentGenreId: string | null;
  proposedKey: string;
  labels: GenreLabels;
  provenance: Provenance;
  reason: 'target-missing' | 'mapping-change';
  createdAt: string;
}

/** Reports how many catalog cache rows an operator cleared. A null provider means all providers. */
export interface CatalogCacheClearResponse {
  schemaVersion: 1;
  provider: string | null;
  searchPages: number;
}

/** Summarizes one protected provider genre refresh. */
export interface GenreRefreshResponse {
  schemaVersion: 1;
  provider: string;
  locale: Locale;
  imported: number;
  unresolved: number;
  conflicts: GenreMappingConflict[];
}

/** Selects how an operator resolves one genre mapping conflict. */
export enum GenreConflictAction {
  KeepCurrent = 'keep-current',
  AcceptProposed = 'accept-proposed',
  Map = 'map',
}

/** Selects how an operator reviews one genre mapping. */
export enum GenreMappingAction {
  Verify = 'verify',
  Map = 'map',
}

/** Requests a conflict resolution. `genreKey` is required for the `map` action. */
export interface GenreConflictResolveRequest {
  action: GenreConflictAction;
  genreKey?: string;
}

/** Requests a mapping review. `genreKey` is required for the `map` action. */
export interface GenreMappingReviewRequest {
  action: GenreMappingAction;
  genreKey?: string;
}

/** Returns the mapping after an operator action. Stale entries need a catalog publish. */
export interface GenreMappingChangeResponse {
  schemaVersion: 1;
  mapping: GenreMappingReview;
  entriesStale: boolean;
}

/** Lists unknown mappings and conflicts without changing provider or catalog state. */
export interface GenreReviewResponse {
  schemaVersion: 1;
  mappings: GenreMappingReview[];
  conflicts: GenreMappingConflict[];
}

export type FieldPath = (string | number)[];

/** Locates a validation failure without including the rejected value. */
export interface ValidationIssue {
  path: FieldPath;
  message: string;
}

/** Carries a structured service error and diagnostic correlation ID. */
export interface ApiError {
  schemaVersion: 1;
  code: ApiErrorCode;
  message: string;
  correlationId: string;
  status: number;
  retryable: boolean;
  issues?: ValidationIssue[];
  retryAfterSeconds?: number;
}

/** Returns the complete active private library at a server revision. */
export interface OwnerSnapshot {
  schemaVersion: 1;
  revision: string;
  entries: ServerEntry[];
}

export type BackupEntry = Omit<Entry, 'schemaVersion' | 'serverVersion' | 'deleted'>;

/** Stores portable active library entries in the current backup format. */
export interface Backup {
  schemaVersion: 1;
  entries: BackupEntry[];
}

/** Counts the effect of replacing the active library with a backup. */
export interface BackupComparison {
  current: number;
  incoming: number;
  added: number;
  updated: number;
  unchanged: number;
  removed: number;
  /** Updated entries whose current copy is newer than the backup copy. */
  conflicts: number;
}

/** Binds a restore confirmation to the owner, backup digest and library revision. */
export interface BackupPreview {
  schemaVersion: 1;
  confirmationToken: string;
  expiresAt: string;
  revision: string;
  comparison: BackupComparison;
}

/** Confirms a previewed restore. An empty backup also needs `confirmEmpty`. */
export interface BackupRestoreRequest {
  backup: Backup;
  confirmationToken: string;
  confirmEmpty?: boolean;
}

/** Shows one entry in a public library without private or identifying fields. */
export type PublicEntry = Pick<
  Entry,
  | 'category'
  | 'userTitle'
  | 'status'
  | 'rating'
  | 'progress'
  | 'snapshot'
  | 'createdAt'
  | 'updatedAt'
>;

/** Returns the public read-only projection of an account library. */
export interface PublicLibrary {
  schemaVersion: 1;
  username: string;
  entries: PublicEntry[];
}

/** The two poster links of a title. */
export type PosterLinks = Pick<Snapshot, 'posterUrl' | 'posterUrlRu'>;

/** Summarizes one public library for the list of public libraries. */
export interface PublicLibrarySummary {
  username: string;
  /** The latest modification time of the shared titles. */
  updatedAt: string;
  /** The number of shared titles for each category. */
  counts: Record<Category, number>;
  /** Poster links of the titles that changed last, the latest first. */
  posters: PosterLinks[];
  /** The title in progress that changed last, or null when the owner watches nothing. */
  watching: { userTitle: string; titles: Titles } | null;
}

/** Selects one page of a public library. See specs/library-api.md#public-library-pages. */
export interface PublicLibraryQuery extends LibraryQuery {
  category: Category;
}

/** Returns one page of a public library with its totals, category counts and genres. */
export interface PublicLibraryPage {
  schemaVersion: 1;
  username: string;
  entries: PublicEntry[];
  page: number;
  size: number;
  /** The number of matches before pagination. */
  total: number;
  /** The number of pages, at least 1. */
  pages: number;
  /** The number of shared titles in each category before search and filters. */
  counts: Record<Category, number>;
  /** The shared genre keys in the selected category before search and filters. */
  genres: string[];
}

/** Returns the number of public library matches of a draft search and filters. */
export interface PublicLibraryCount {
  schemaVersion: 1;
  total: number;
}

/** Returns one page of the public libraries. */
export interface PublicLibraryList {
  schemaVersion: 1;
  libraries: PublicLibrarySummary[];
  page: number;
  hasMore: boolean;
}

/** Reports the public library username of an account. Null means public access is off. */
export interface AccountUsername {
  schemaVersion: 1;
  username: string | null;
}

/** Marks the position from which replication should resume. */
export interface Checkpoint {
  cursor: string;
  entryId: string | null;
}

/** Pairs a proposed document with its assumed server state. */
export interface ReplicationRow {
  assumedMaster: CompactServerEntry | null;
  proposed: CompactEntry;
}

/** Submits a bounded batch of proposed library changes. */
export interface ReplicationPush {
  schemaVersion: 1;
  rows: ReplicationRow[];
}

/** Reports a rejected change and the current server document when available. */
export interface Conflict {
  entryId: string;
  reason: ConflictReason;
  serverDocument: CompactServerEntry | null;
}

/** Returns conflicts and rejected rows from a replication push. */
export interface ReplicationPushResponse {
  schemaVersion: 1;
  conflicts: Conflict[];
  /** Locates rows the server rejected, as `['rows', index, ...]`; omitted when every row is valid. */
  issues?: ValidationIssue[];
}

/** Requests server changes after a checkpoint. */
export interface ReplicationPull {
  schemaVersion: 1;
  checkpoint: Checkpoint | null;
  limit: number;
}

/** Returns changed documents, including tombstones, and the next checkpoint. */
export interface ReplicationPullResponse {
  schemaVersion: 1;
  documents: ServerEntry[];
  checkpoint: Checkpoint;
  hasMore: boolean;
}

/** Retained locally until the owner deliberately reapplies or dismisses rejected intent. */
export interface RejectedIntent {
  schemaVersion: 1;
  proposed: Entry;
  conflict: Conflict;
  recordedAt: string;
}

/** Identifies the authenticated Filecab account without exposing Google identity or credentials. */
export interface AccountInfo {
  schemaVersion: 1;
  ownerId: string;
  /** Verified Google email for display to its owner only; null when unknown. */
  email: string | null;
  /** True for a catalog operator. It controls only the display, not the access. */
  operator: boolean;
}

/** Carries Filecab credentials only between the backend and privileged extension worker. */
export interface ExtensionSession {
  schemaVersion: 1;
  ownerId: string;
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: string;
  sessionExpiresAt: string;
}

/** Reports public Google-login readiness for one submitted Chrome extension ID. */
export interface ExtensionLoginConfig {
  schemaVersion: 1;
  googleEnabled: boolean;
  extensionAllowed: boolean;
}

/** Creates an owner entry while leaving catalog snapshots and server state authoritative. */
export interface CreateLibraryEntry extends EntryPatch {
  entryId?: string;
  catalogId?: string | null;
  category: Category;
}

/** Applies editable fields only when the current server version still matches. */
export interface UpdateLibraryEntry extends EntryPatch {
  expectedVersion: string;
}

/** Selects the surviving identity and editable field choices for an explicit merge. */
export interface MergeEntriesRequest {
  survivorId: string;
  survivorVersion: string;
  removedId: string;
  removedVersion: string;
  fields: EntryPatch;
}

/** Shows a current server document alongside unsaved proposed intent. */
export interface LibraryPreviewChange {
  before: ServerEntry;
  proposed: Entry;
}

/** Binds an owner-visible preview to its exact choices and current document state. */
export interface LibraryMutationPreview {
  schemaVersion: 1;
  previewToken: string;
  expiresAt: string;
  changes: LibraryPreviewChange[];
}

/** Returns all committed documents affected by a merge or catalog association. */
export interface LibraryMutationResult {
  schemaVersion: 1;
  entries: CompactServerEntry[];
}
