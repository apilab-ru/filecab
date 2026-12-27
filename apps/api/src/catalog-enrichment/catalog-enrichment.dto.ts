import { ApiProperty } from '@nestjs/swagger';
import {
  CatalogEnrichmentJobState,
  CatalogEnrichmentOutcome,
  type CatalogEnrichmentJob,
  type CatalogEnrichmentStatus,
} from '@filecab/contracts';

/** Documents a description enrichment job. */
export class CatalogEnrichmentJobDto implements CatalogEnrichmentJob {
  @ApiProperty({ type: String, format: 'uuid' }) jobId!: string;
  @ApiProperty({ type: String, example: 'smotret' }) provider!: string;
  @ApiProperty({ enum: CatalogEnrichmentJobState, enumName: 'CatalogEnrichmentJobState' })
  state!: CatalogEnrichmentJobState;
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'number' },
    description: 'Counts by CatalogEnrichmentOutcome.',
  })
  counts!: Partial<Record<CatalogEnrichmentOutcome, number>>;
  @ApiProperty({ type: Number, minimum: 0, description: 'Library entries with a new snapshot' })
  entries!: number;
  @ApiProperty({ type: Number, minimum: 0, description: 'Waits for a provider limit or outage' })
  pauses!: number;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) resumeAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) error!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) finishedAt!: string | null;
}

/** Documents the latest description enrichment job. */
export class CatalogEnrichmentStatusDto implements CatalogEnrichmentStatus {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: () => CatalogEnrichmentJobDto, nullable: true })
  job!: CatalogEnrichmentJobDto | null;
}
