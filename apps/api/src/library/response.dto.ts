import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { DescriptionSources } from '@filecab/contracts';

/** Documents the origin and verification state of catalog metadata. */
export class ProvenanceDto {
  @ApiProperty({ type: String }) source!: string;
  @ApiProperty({ type: String, format: 'date-time' }) retrievedAt!: string;
  @ApiProperty({ type: Boolean }) verified!: boolean;
}

/** Documents a provider reference: a lowercase source key and an exact string ID. */
export class ProviderReferenceDto {
  @ApiProperty({ type: String, example: 'imdb' }) source!: string;
  @ApiProperty({
    type: String,
    example: 'tt0133093',
    description: 'A TMDB ID is movie/{id} or tv/{id}.',
  })
  id!: string;
}

/** Documents the Russian and English labels of a genre. Each language is optional. */
export class GenreLabelsDto {
  @ApiPropertyOptional({ type: String, example: 'Приключения' }) ru?: string;
  @ApiPropertyOptional({ type: String, example: 'Adventure' }) en?: string;
}

/** Documents an attributed provider score independently of personal rating. */
export class ProviderRatingDto {
  @ApiProperty({ type: Number }) value!: number;
  @ApiProperty({ type: Number }) scale!: number;
  @ApiProperty({ type: () => ProvenanceDto }) provenance!: ProvenanceDto;
}

/** Documents the complete retained catalog snapshot, including nullable unknown metadata. */
export class SnapshotDto {
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    description: 'One title for each language code',
    example: {
      en: 'Attack on Titan OAD',
      ru: 'Атака титанов OVA',
      'ja-Latn': 'Shingeki no Kyojin OAD',
    },
  })
  titles!: Record<string, string>;
  @ApiProperty({
    type: 'object',
    properties: { ru: { type: 'string' }, en: { type: 'string' } },
    description: 'One description for each app locale',
    example: { ru: 'Описание', en: 'Description' },
  })
  descriptions!: Partial<Record<'ru' | 'en', string>>;
  @ApiProperty({
    type: 'object',
    nullable: true,
    description: 'Source of each description language',
    additionalProperties: {
      type: 'object',
      properties: { source: { type: 'string' }, url: { type: 'string', format: 'uri' } },
    },
  })
  descriptionSources!: DescriptionSources | null;
  @ApiProperty({ type: String, nullable: true, description: 'Global poster link or stored path' })
  posterUrl!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Poster link that works in Russia' })
  posterUrlRu!: string | null;
  @ApiProperty({ type: 'integer', nullable: true }) year!: number | null;
  @ApiProperty({ type: [String], example: ['adventure', 'comedy'] }) genres!: string[];
  @ApiProperty({
    type: String,
    nullable: true,
    enum: [
      'movie',
      'tv',
      'special',
      'ova',
      'ona',
      'music',
      'cartoon',
      'tv-series',
      'animated-series',
      'unknown',
      null,
    ],
  })
  format!: string | null;
  @ApiProperty({ type: 'integer', nullable: true, minimum: 1 }) episodeCount!: number | null;
  @ApiProperty({ type: 'integer', nullable: true, minimum: 0 }) availableEpisodeCount!:
    number | null;
  @ApiProperty({ type: [ProviderRatingDto] }) providerRatings!: ProviderRatingDto[];
  @ApiProperty({ type: [ProviderReferenceDto] }) references!: ProviderReferenceDto[];
}

/** Documents an original viewing URL and its authoritative normalization policy. */
export class SourceDto {
  @ApiProperty({ type: String, format: 'uri' }) originalUrl!: string;
  @ApiProperty({ type: String, format: 'uri' }) normalizedUrl!: string;
  @ApiProperty({ type: String, enum: ['generic-v1'] }) policyVersion!: 'generic-v1';
}

/** Documents a complete private document, including fields needed for filtering and replication. */
export class EntryDto {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: String, format: 'uuid', readOnly: true }) entryId!: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) catalogId!: string | null;
  @ApiProperty({ type: String, enum: ['anime', 'films', 'tv'] }) category!: string;
  @ApiProperty({ type: String, maxLength: 10000 }) userTitle!: string;
  @ApiProperty({
    type: String,
    enum: ['planned', 'process', 'complete', 'drop', 'hide', null],
    nullable: true,
  })
  status!: string | null;
  @ApiProperty({ type: 'integer', minimum: 0, maximum: 10 }) rating!: number;
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    maximum: Number.MAX_SAFE_INTEGER,
    nullable: true,
    description: 'Null means unknown progress.',
  })
  progress!: number | null;
  @ApiProperty({ type: String, maxLength: 100000 }) comment!: string;
  @ApiProperty({ type: [SourceDto] }) sources!: SourceDto[];
  @ApiProperty({ type: () => SnapshotDto }) snapshot!: SnapshotDto;
  @ApiProperty({ type: String, format: 'date-time', readOnly: true }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time', readOnly: true }) updatedAt!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Null identifies unsaved preview intent.',
  })
  serverVersion!: string | null;
  @ApiProperty({ type: Boolean }) deleted!: boolean;
}

/** Documents a committed document with a required canonical string version. */
export class ServerEntryDto extends EntryDto {
  @ApiProperty({
    type: String,
    nullable: false,
    pattern: '^[1-9][0-9]{0,127}$',
    description: 'Committed decimal-string server version.',
  })
  declare serverVersion: string;
}

/**
 * Documents a committed document of a mutation response. An entry with a catalog link has no
 * snapshot: the client keeps the snapshot that it has. See specs/library-api.md.
 */
export class CompactServerEntryDto extends ServerEntryDto {
  @ApiProperty({
    type: () => SnapshotDto,
    required: false,
    description: 'Omitted when the entry has a catalog link.',
  })
  declare snapshot: SnapshotDto;
}

/** Documents the entire private active library at one consistent server revision. */
export class OwnerSnapshotDto {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: String, pattern: '^(0|[1-9][0-9]{0,127})$', example: '0' })
  revision!: string;
  @ApiProperty({ type: [ServerEntryDto] }) entries!: ServerEntryDto[];
}

/** Documents current state and proposed intent before an explicit two-entry operation. */
export class PreviewChangeDto {
  @ApiProperty({ type: () => ServerEntryDto }) before!: ServerEntryDto;
  @ApiProperty({ type: () => EntryDto }) proposed!: EntryDto;
}

/** Documents a short-lived owner/choices/version-bound confirmation preview. */
export class MutationPreviewDto {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: String, maxLength: 256 }) previewToken!: string;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt!: string;
  @ApiProperty({ type: [PreviewChangeDto] }) changes!: PreviewChangeDto[];
}

/** Documents every committed entry affected by a two-entry mutation. */
export class MutationResultDto {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: [CompactServerEntryDto] }) entries!: CompactServerEntryDto[];
}
