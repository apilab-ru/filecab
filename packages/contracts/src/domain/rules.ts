import { DescriptionSourceKey } from '../models/description-source-key';
import { Locale } from '../models/locale';
import { mergePosterUrl, mergePosterUrlRu } from './posters';
import type {
  Entry,
  EntryPatch,
  Genre,
  Descriptions,
  DescriptionSources,
  GenreLabels,
  ProviderReference,
  ProviderRating,
  Snapshot,
  RemoteListIdentity,
  Titles,
} from '../models/index';

/**
 * Selects the link that a merge keeps: the link of the entry with the latest modified time.
 * If that entry has no link, the merge keeps the link of the other entry. Equal times favor the survivor.
 */
export function mergedLink(
  survivor: Pick<Entry, 'sources' | 'updatedAt'>,
  removed: Pick<Entry, 'sources' | 'updatedAt'>,
): Entry['sources'] {
  const [latest, earlier] =
    Date.parse(removed.updatedAt) > Date.parse(survivor.updatedAt)
      ? [removed, survivor]
      : [survivor, removed];

  return (latest.sources.length ? latest.sources : earlier.sources).slice(0, 1);
}

/** Creates a snapshot with no known catalog metadata. */
export function emptySnapshot(): Snapshot {
  return {
    titles: {},
    descriptions: {},
    descriptionSources: null,
    posterUrl: null,
    posterUrlRu: null,
    year: null,
    genres: [],
    format: null,
    episodeCount: null,
    availableEpisodeCount: null,
    providerRatings: [],
    references: [],
  };
}

/** Description sources of the enrichment job. A provider text does not replace their `en`. */
export const ENRICHMENT_DESCRIPTION_SOURCES: readonly string[] =
  Object.values(DescriptionSourceKey);

/**
 * Merges the descriptions and their sources. An incoming language replaces the text and the
 * source of that language only. A provider text does not replace an `en` description of the
 * enrichment job.
 */
function mergeDescriptions(
  existing: Snapshot,
  incoming: Snapshot,
): Pick<Snapshot, 'descriptions' | 'descriptionSources'> {
  const descriptions: Descriptions = { ...existing.descriptions };
  const sources: DescriptionSources = { ...existing.descriptionSources };

  for (const locale of Object.values(Locale)) {
    const text = incoming.descriptions[locale];

    if (!text) continue;

    const source = incoming.descriptionSources?.[locale];
    const known = sources[locale];
    const enriched =
      locale === Locale.En &&
      descriptions[locale] &&
      known &&
      ENRICHMENT_DESCRIPTION_SOURCES.includes(known.source);

    if (enriched && !ENRICHMENT_DESCRIPTION_SOURCES.includes(source?.source ?? '')) continue;

    descriptions[locale] = text;

    if (source) sources[locale] = source;
    else delete sources[locale];
  }

  return { descriptions, descriptionSources: Object.keys(sources).length ? sources : null };
}

/** Safely enriches metadata while retaining fields omitted from a partial refresh. */
export function mergeCatalogSnapshots(existing: Snapshot, incoming: Snapshot): Snapshot {
  const mergeReferences = (known: ProviderReference[], fresh: ProviderReference[]) => {
    const merged = new Map(known.map((reference) => [referenceKey(reference), reference]));

    for (const reference of fresh) merged.set(referenceKey(reference), reference);

    return [...merged.values()];
  };
  const mergeRatings = (known: ProviderRating[], fresh: ProviderRating[]) => {
    const merged = new Map(known.map((rating) => [rating.provenance.source, rating]));

    for (const rating of fresh) merged.set(rating.provenance.source, rating);

    return [...merged.values()];
  };

  return {
    titles: { ...existing.titles, ...incoming.titles },
    ...mergeDescriptions(existing, incoming),
    posterUrl: mergePosterUrl(existing.posterUrl, incoming.posterUrl),
    posterUrlRu: mergePosterUrlRu(existing.posterUrlRu, incoming.posterUrlRu),
    year: incoming.year ?? existing.year,
    genres: incoming.genres.length
      ? [...new Set([...existing.genres, ...incoming.genres])]
      : existing.genres,
    format: incoming.format ?? existing.format,
    episodeCount: incoming.episodeCount ?? existing.episodeCount,
    availableEpisodeCount: incoming.availableEpisodeCount ?? existing.availableEpisodeCount,
    providerRatings: mergeRatings(existing.providerRatings, incoming.providerRatings),
    references: mergeReferences(existing.references, incoming.references),
  };
}

/** Returns a positive safe episode count or null for unknown totals. */
export function normalizeEpisodeTotal(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
}

/** Describes selected display text with its language and origin. */
export interface DisplayText {
  text: string;
  requestedLocale: Locale;
  language: string | null;
  origin: 'catalog' | 'user' | 'fallback';
}

/** A catalog text and the language key that it has in a snapshot map. */
interface KeyedText {
  language: string;
  text: string;
}

/** Builds display text from a catalog title or description. */
function localized(value: KeyedText, locale: Locale): DisplayText {
  return { text: value.text, requestedLocale: locale, language: value.language, origin: 'catalog' };
}

/** Builds user or fallback display text. */
function ownText(text: string, locale: Locale, origin: 'user' | 'fallback'): DisplayText {
  return { text, requestedLocale: locale, language: null, origin };
}

/** Selects a user title, catalog title or supplied fallback for display. */
export function titleFor(
  snapshot: Snapshot,
  locale: Locale,
  unavailableLabel: string,
  userTitle = '',
): DisplayText {
  if (userTitle.trim()) return ownText(userTitle, locale, 'user');

  const value = catalogTitle(snapshot, locale);

  return value ? localized(value, locale) : ownText(unavailableLabel, locale, 'fallback');
}

/** Tests one title of a snapshot: its language key and its text. */
type TitleMatch = (language: string, text: string) => boolean;

/** Finds a letter that is not Latin. */
const NON_LATIN_LETTER = /[^\P{L}\p{Script=Latin}]/u;

/** Matches a title key with the Latin script, for example `ja-Latn`. */
const latinKey: TitleMatch = (language) => language.split('-').includes('Latn');

/** The title order of each locale before the first title. See LANG-03. */
const TITLE_ORDER: Readonly<Record<Locale, readonly TitleMatch[]>> = {
  [Locale.En]: [
    (language) => language === Locale.En,
    (language) => language.startsWith(`${Locale.En}-`),
    latinKey,
    (_language, text) => LATIN.test(text) && !NON_LATIN_LETTER.test(text),
  ],
  [Locale.Ru]: [
    (language) => language === Locale.Ru,
    (language) => language.startsWith(`${Locale.Ru}-`),
    (language) => language === Locale.En,
    latinKey,
  ],
};

/** Selects the snapshot title in the title order of the locale, then the first title. */
function catalogTitle(snapshot: Snapshot, locale: Locale): KeyedText | undefined {
  const entries = Object.entries(snapshot.titles);
  let match: [string, string] | undefined;

  for (const matches of TITLE_ORDER[locale]) {
    match = entries.find(([language, text]) => matches(language, text));

    if (match) break;
  }

  match ??= entries[0];

  return match ? { language: match[0], text: match[1] } : undefined;
}

/**
 * Selects the displayed title of an entry. A linked entry shows the catalog title for the locale.
 * Its user title shows only when the snapshot has no title. An unlinked entry shows its user title
 * first.
 */
export function entryTitleFor(
  entry: Pick<Entry, 'catalogId' | 'snapshot' | 'userTitle'>,
  locale: Locale,
  unavailableLabel: string,
): DisplayText {
  const value = entry.catalogId ? catalogTitle(entry.snapshot, locale) : undefined;

  if (value) return localized(value, locale);

  return titleFor(entry.snapshot, locale, unavailableLabel, entry.userTitle);
}

/** Selects a catalog description, user comment or supplied fallback. */
export function descriptionFor(
  snapshot: Snapshot,
  locale: Locale,
  comment: string,
  emptyLabel: string,
): DisplayText {
  const other = locale === Locale.Ru ? Locale.En : Locale.Ru;
  const language = snapshot.descriptions[locale] ? locale : other;
  const text = snapshot.descriptions[language];

  if (text) return localized({ language, text }, locale);

  return comment.trim()
    ? ownText(comment, locale, 'user')
    : ownText(emptyLabel, locale, 'fallback');
}

/**
 * Selects the label of a genre key from the genre list: the label of the locale, then of the
 * other locale, then the key itself.
 */
export function genreLabelFor(
  key: string,
  genres: ReadonlyMap<string, Genre>,
  locale: Locale,
): string {
  const labels = genres.get(key)?.labels ?? {};

  return labels[locale] || Object.values(labels).find(Boolean) || key;
}

const CYRILLIC = /\p{Script=Cyrillic}/u;

const LATIN = /\p{Script=Latin}/u;

/**
 * Returns the label language of a genre text. A Russian or English tag is kept. An unknown tag
 * (`und` or none) uses the script of the text: Cyrillic is Russian and Latin is English.
 * Other languages and scripts return null.
 */
export function genreLabelLanguage(text: string, language = 'und'): Locale | null {
  const base = language.trim().toLowerCase().split('-')[0];

  if (base === Locale.Ru || base === Locale.En) return base;

  if (base && base !== 'und') return null;

  if (CYRILLIC.test(text)) return Locale.Ru;

  if (LATIN.test(text)) return Locale.En;

  return null;
}

/** Builds genre labels from tagged texts. A later text of the same language replaces an earlier one. */
export function genreLabelsFrom(values: { text: string; language?: string }[]): GenreLabels {
  const labels: GenreLabels = {};

  for (const { text, language } of values) {
    const value = text.trim();
    const locale = value ? genreLabelLanguage(value, language) : null;

    if (locale) labels[locale] = value;
  }

  return labels;
}

const TITLE_TAG = /^([a-z]{2,3})(?:-([a-z]{4}))?(?:-([a-z]{2}))?$/;

/** Language aliases that providers send instead of a language code. */
const TITLE_ALIASES: Record<string, string> = { jp: 'ja' };

/**
 * Returns the title key of a provider language tag, for example `ja-Latn` for `JA-LATN` and `ja`
 * for `jp`. `und` and tags that are not language codes, such as `short`, return null.
 */
export function titleLanguage(tag: string): string | null {
  const match = TITLE_TAG.exec(tag.trim().toLowerCase());

  if (!match) return null;

  const [, base = '', script, region] = match;
  const language = TITLE_ALIASES[base] ?? base;

  if (language === 'und') return null;

  return [
    language,
    ...(script ? [script.charAt(0).toUpperCase() + script.slice(1)] : []),
    ...(region ? [region.toUpperCase()] : []),
  ].join('-');
}

/**
 * Builds a title map from provider titles in their priority order. The first title of each
 * language stays. Blank titles and tags that are not languages are skipped. A title without a
 * language tag uses the script of its text, like a genre label.
 */
export function titlesFrom(values: { text: string; language?: string }[]): Titles {
  const titles: Titles = {};

  for (const { text, language = 'und' } of values) {
    const value = text.trim();
    const key = value ? (titleLanguage(language) ?? untaggedLanguage(value, language)) : null;

    if (key && !(key in titles)) titles[key] = value;
  }

  return titles;
}

/** Returns the locale of a text with the unknown tag `und` from its script, or null. */
function untaggedLanguage(text: string, language: string): Locale | null {
  return language.trim().toLowerCase() === 'und' ? genreLabelLanguage(text) : null;
}

/**
 * Builds a description map from provider descriptions in their priority order. Only Russian and
 * English stay. A description without a language uses the script of its text. The first
 * description of each locale stays.
 */
export function descriptionsFrom(values: { text: string; language?: string }[]): Descriptions {
  const descriptions: Descriptions = {};

  for (const { text, language } of values) {
    const value = text.trim();
    const locale = value ? genreLabelLanguage(value, language) : null;

    if (locale && !descriptions[locale]) descriptions[locale] = value;
  }

  return descriptions;
}

/** Lists the catalog titles of a snapshot in all languages. */
export function snapshotTitles(snapshot: Pick<Snapshot, 'titles'>): string[] {
  return Object.values(snapshot.titles);
}

/** Builds an identity key scoped to the provider, account and remote entity. */
export function remoteListKey(record: RemoteListIdentity): string {
  return JSON.stringify([record.provider, record.accountId, record.entity, record.recordId]);
}

/** Builds a provider reference key from the source and the ID. */
export function referenceKey(reference: ProviderReference): string {
  return JSON.stringify([reference.source, reference.id]);
}

/** Checks whether two references name the same provider record. */
export function equivalentReferences(a: ProviderReference, b: ProviderReference): boolean {
  return a.source === b.source && a.id === b.id;
}

/** Checks whether two references name different records of the same source. */
export function contradictoryReferences(a: ProviderReference, b: ProviderReference): boolean {
  return a.source === b.source && a.id !== b.id;
}
export type MatchResult =
  | { kind: 'none' }
  | {
      kind: 'match';
      entryId: string;
      matchedBy: 'catalog' | 'reference' | 'source';
      categoryConflict: boolean;
    }
  | { kind: 'conflict'; entryIds: string[] };

/** Matches active entries by catalog, reference or source and reports conflicts. */
export function matchEntry(
  entries: readonly Entry[],
  candidate: Pick<Entry, 'category' | 'catalogId' | 'snapshot' | 'sources'>,
): MatchResult {
  const active = entries.filter((entry) => !entry.deleted);
  const catalog = active.filter(
    (entry) => candidate.catalogId !== null && entry.catalogId === candidate.catalogId,
  );
  const reference = active.filter((entry) =>
    entry.snapshot.references.some((a) =>
      candidate.snapshot.references.some((b) => equivalentReferences(a, b)),
    ),
  );
  const source = active.filter((entry) =>
    entry.sources.some((a) => candidate.sources.some((b) => a.normalizedUrl === b.normalizedUrl)),
  );
  const ids = [
    ...new Set([...catalog, ...reference, ...source].map((entry) => entry.entryId)),
  ].sort();

  if (ids.length > 1)
    return {
      kind: 'conflict',
      entryIds: ids,
    };

  const matched = catalog[0] ?? reference[0] ?? source[0];

  if (!matched)
    return {
      kind: 'none',
    };

  if (
    (matched.catalogId && candidate.catalogId && matched.catalogId !== candidate.catalogId) ||
    matched.snapshot.references.some((a) =>
      candidate.snapshot.references.some((b) => contradictoryReferences(a, b)),
    )
  )
    return { kind: 'conflict', entryIds: [matched.entryId] };

  let matchedBy: 'catalog' | 'reference' | 'source' = 'source';

  if (catalog.length) matchedBy = 'catalog';
  else if (reference.length) matchedBy = 'reference';

  return {
    kind: 'match',
    entryId: matched.entryId,
    matchedBy,
    categoryConflict: matched.category !== candidate.category,
  };
}

/** Extracts user-editable values for semantic comparison. */
function editable(entry: Entry): unknown[] {
  return [
    entry.category,
    entry.userTitle,
    entry.status,
    entry.rating,
    entry.progress,
    entry.comment,
    entry.sources.map((source) => [source.originalUrl, source.normalizedUrl, source.policyVersion]),
  ];
}

/** Checks whether user-editable values differ between entries. */
export function hasSemanticChange(before: Entry, after: Entry): boolean {
  return JSON.stringify(editable(before)) !== JSON.stringify(editable(after));
}

/** An entry has at most one viewing link. */
export const MAX_ENTRY_SOURCES = 1;

/** Builds a draft from a typed patch; the caller decides where to persist it. */
export function previewEntryPatch(entry: Entry, input: EntryPatch): Entry {
  const { sourceUrls, ...patch } = input;

  return {
    ...entry,
    category: patch.category ?? entry.category,
    userTitle: patch.userTitle ?? entry.userTitle,
    status: patch.status === undefined ? entry.status : patch.status,
    rating: patch.rating ?? entry.rating,
    progress: patch.progress === undefined ? entry.progress : patch.progress,
    comment: patch.comment ?? entry.comment,
    sources:
      sourceUrls === undefined
        ? entry.sources
        : sourceUrls.map((originalUrl) => ({
            originalUrl,
            normalizedUrl: normalizeSourceUrl(originalUrl),
            policyVersion: 'generic-v1',
          })),
  };
}

/** Authoritative service supplies time/version; owner checks and transaction are step 4. */
export function applyEntryPatch(
  entry: Entry,
  input: EntryPatch,
  now: string,
  nextVersion: string,
): Entry {
  const proposed = previewEntryPatch(entry, input);

  if (!hasSemanticChange(entry, proposed)) return entry;

  return { ...proposed, updatedAt: now, serverVersion: nextVersion };
}

/** Merges keyed values, replacing existing values with incoming matches. */
function mergeBy<T>(previous: T[], incoming: T[], key: (value: T) => string): T[] {
  const values = new Map(previous.map((value) => [key(value), value]));
  incoming.forEach((value) => values.set(key(value), value));

  return [...values.values()];
}

/** Missing provider metadata never erases known values or other translations. */
export function enrichSnapshot(previous: Snapshot, incoming: Snapshot): Snapshot {
  const references = mergeBy(previous.references, incoming.references, referenceKey);

  return {
    titles: { ...previous.titles, ...incoming.titles },
    ...mergeDescriptions(previous, incoming),
    posterUrl: mergePosterUrl(previous.posterUrl, incoming.posterUrl),
    posterUrlRu: mergePosterUrlRu(previous.posterUrlRu, incoming.posterUrlRu),
    year: incoming.year ?? previous.year,
    genres: [...new Set([...previous.genres, ...incoming.genres])],
    format: incoming.format ?? previous.format,
    episodeCount: incoming.episodeCount ?? previous.episodeCount,
    availableEpisodeCount: incoming.availableEpisodeCount ?? previous.availableEpisodeCount,
    providerRatings: mergeBy(
      previous.providerRatings,
      incoming.providerRatings,
      (value) => value.provenance.source,
    ),
    references,
  };
}

/** Removes the snapshot of an entry with a catalog link. Its catalog item supplies the snapshot. */
export function compactEntry<T extends Entry>(
  entry: T,
): Omit<T, 'snapshot'> & { snapshot?: Snapshot } {
  if (entry.catalogId === null) return entry;

  const { snapshot: _snapshot, ...compact } = entry;

  return compact;
}

/**
 * Restores the snapshot of a compact entry. A compact entry with a catalog link takes the given
 * snapshot, which the client already has. An entry with a snapshot keeps it.
 */
export function withSnapshot<T extends { snapshot?: Snapshot }>(
  entry: T,
  known: Snapshot | undefined,
): T & { snapshot: Snapshot } {
  return { ...entry, snapshot: entry.snapshot ?? known ?? emptySnapshot() };
}

/** Enriches an entry snapshot while preserving entry fields. */
export function refreshEntrySnapshot(entry: Entry, incoming: Snapshot): Entry {
  return { ...entry, snapshot: enrichSnapshot(entry.snapshot, incoming) };
}

/** Normalizes URL syntax while preserving path, query and fragment semantics. */
export function normalizeSourceUrl(url: string): string {
  return new URL(url).href;
}
