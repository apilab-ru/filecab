import { ApiProperty } from '@nestjs/swagger';
import {
  CatalogImportJobKind,
  CatalogImportJobState,
  CatalogImportPhase,
  CatalogProvider,
  type CatalogImportJob,
  type CatalogImportOutcome,
  type CatalogImportStart,
  type CatalogImportStatus,
  type CatalogUpstreamMissing,
} from '@filecab/contracts';
import { IsIn } from 'class-validator';

/** The providers that have an import job. */
export const CATALOG_IMPORT_PROVIDERS: string[] = [CatalogProvider.Tmdb, CatalogProvider.Smotret];

/** Names the provider of an import job. */
export class CatalogImportProviderDto implements CatalogImportStart {
  @ApiProperty({ enum: CATALOG_IMPORT_PROVIDERS, example: CatalogProvider.Tmdb })
  @IsIn(CATALOG_IMPORT_PROVIDERS)
  provider!: string;
}

/** Documents an import job. */
export class CatalogImportJobDto implements CatalogImportJob {
  @ApiProperty({ type: String, format: 'uuid' }) jobId!: string;
  @ApiProperty({ type: String, example: CatalogProvider.Tmdb }) provider!: string;
  @ApiProperty({ enum: CatalogImportJobKind, enumName: 'CatalogImportJobKind' })
  kind!: CatalogImportJobKind;
  @ApiProperty({ enum: CatalogImportJobState, enumName: 'CatalogImportJobState' })
  state!: CatalogImportJobState;
  @ApiProperty({ enum: CatalogImportPhase, enumName: 'CatalogImportPhase', nullable: true })
  phase!: CatalogImportPhase | null;
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'number' },
    description: 'Counts by CatalogImportOutcome.',
  })
  counts!: Partial<Record<CatalogImportOutcome, number>>;
  @ApiProperty({ type: Number, minimum: 0, description: 'Library entries with a new snapshot' })
  entries!: number;
  @ApiProperty({ type: Number, minimum: 0, description: 'Waits for a provider limit or outage' })
  pauses!: number;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) resumeAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) error!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) finishedAt!: string | null;
}

/** Documents the stored records that the provider no longer returns. */
export class CatalogUpstreamMissingDto implements CatalogUpstreamMissing {
  @ApiProperty({ type: Number, minimum: 0 }) count!: number;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  oldestFetchedAt!: string | null;
}

/** Documents the latest import job of a provider. */
export class CatalogImportStatusDto implements CatalogImportStatus {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: () => CatalogImportJobDto, nullable: true })
  job!: CatalogImportJobDto | null;
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'The next scheduled start',
  })
  nextRunAt!: string | null;
  @ApiProperty({ type: () => CatalogUpstreamMissingDto })
  upstreamMissing!: CatalogUpstreamMissingDto;
}
