import {
  CatalogImportJobKind,
  CatalogImportJobState,
  CatalogJobType,
  CatalogProvider,
  Category,
  type CatalogImportQueue,
  type CatalogImportQueueCategory,
  type CatalogJobDaily,
  type CatalogJobDay,
  type CatalogJobHistory,
  type CatalogJobHistoryItem,
  QuickMarkingJobKind,
  QuickMarkingJobState,
  type QuickMarkingJob,
} from '@filecab/contracts';
import { ApiExtraModels, ApiProperty, ApiPropertyOptional, getSchemaPath } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { CatalogEnrichmentJobDto } from '../catalog-enrichment/catalog-enrichment.dto';
import {
  CATALOG_IMPORT_PROVIDERS,
  CatalogImportJobDto,
} from '../catalog-import/catalog-import.dto';
import { CatalogRefreshJobDto } from '../catalog-refresh/catalog-refresh.dto';

/** The providers that have an import queue. */
const IMPORT_QUEUE_PROVIDERS: string[] = [CatalogProvider.Tmdb];

/** The provider filter values: a provider, or the `job` value of a quick marking job. */
export const JOB_PROVIDERS: string[] = [
  ...CATALOG_IMPORT_PROVIDERS,
  ...Object.values(QuickMarkingJobKind),
];

/** Names the provider of an import queue. */
export class CatalogImportQueueQueryDto {
  @ApiProperty({ enum: IMPORT_QUEUE_PROVIDERS })
  @IsIn(IMPORT_QUEUE_PROVIDERS)
  provider!: string;
}

/** Selects the jobs of a type and, optionally, of one provider. */
export class CatalogJobDailyQueryDto {
  @ApiProperty({ enum: CatalogJobType })
  @IsEnum(CatalogJobType)
  type!: CatalogJobType;

  @ApiPropertyOptional({ enum: JOB_PROVIDERS })
  @IsOptional()
  @IsIn(JOB_PROVIDERS)
  provider?: string;

  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 90, default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  days: number = 30;
}

/** Selects one page of the job history. */
export class CatalogJobHistoryQueryDto {
  @ApiProperty({ enum: CatalogJobType })
  @IsEnum(CatalogJobType)
  type!: CatalogJobType;

  @ApiPropertyOptional({ enum: JOB_PROVIDERS })
  @IsOptional()
  @IsIn(JOB_PROVIDERS)
  provider?: string;

  @ApiPropertyOptional({ enum: CatalogImportJobKind, description: 'Import jobs only' })
  @IsOptional()
  @IsEnum(CatalogImportJobKind)
  kind?: CatalogImportJobKind;

  /** All job types have the states of the import job. */
  @ApiPropertyOptional({ enum: CatalogImportJobState })
  @IsOptional()
  @IsEnum(CatalogImportJobState)
  state?: CatalogImportJobState;

  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 100, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 50;

  @ApiPropertyOptional({ type: String, description: 'nextCursor of the previous page' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;
}

/** Documents an import job of the history. */
export class CatalogImportHistoryJobDto extends CatalogImportJobDto {
  @ApiProperty({ type: Number, nullable: true }) durationSeconds!: number | null;
}

/** Documents a detail refresh job of the history. */
export class CatalogRefreshHistoryJobDto extends CatalogRefreshJobDto {
  @ApiProperty({ type: Number, nullable: true }) durationSeconds!: number | null;
}

/** Documents a description job of the history. */
export class CatalogEnrichmentHistoryJobDto extends CatalogEnrichmentJobDto {
  @ApiProperty({ type: Number, nullable: true }) durationSeconds!: number | null;
}

/** Documents a quick marking job. The admin routes of the feature reuse it. */
export class QuickMarkingJobDto implements QuickMarkingJob {
  @ApiProperty({ type: String, format: 'uuid' }) jobId!: string;
  @ApiProperty({ enum: QuickMarkingJobKind, enumName: 'QuickMarkingJobKind' })
  job!: QuickMarkingJobKind;
  @ApiProperty({ enum: QuickMarkingJobState, enumName: 'QuickMarkingJobState' })
  state!: QuickMarkingJobState;
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'number' },
    description: 'Counts by QuickMarkingOutcome, and the queue build tiles by category.',
  })
  counts!: QuickMarkingJob['counts'];
  @ApiProperty({ type: Number, minimum: 0 }) entries!: number;
  @ApiProperty({ type: Number, minimum: 0 }) pauses!: number;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) resumeAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) error!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) finishedAt!: string | null;
}

/** Documents a quick marking job of the history. */
export class QuickMarkingHistoryJobDto extends QuickMarkingJobDto {
  @ApiProperty({ type: Number, nullable: true }) durationSeconds!: number | null;
}

const HISTORY_JOB_DTOS = [
  CatalogImportHistoryJobDto,
  CatalogRefreshHistoryJobDto,
  CatalogEnrichmentHistoryJobDto,
  QuickMarkingHistoryJobDto,
];

/** Documents one page of the job history. */
@ApiExtraModels(...HISTORY_JOB_DTOS)
export class CatalogJobHistoryDto implements CatalogJobHistory {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({
    type: 'array',
    items: { oneOf: HISTORY_JOB_DTOS.map((dto) => ({ $ref: getSchemaPath(dto) })) },
  })
  items!: CatalogJobHistoryItem[];
  @ApiProperty({ type: String, nullable: true }) nextCursor!: string | null;
}

/** Documents the jobs of one UTC day. */
export class CatalogJobDayDto implements CatalogJobDay {
  @ApiProperty({ type: String, format: 'date' }) date!: string;
  @ApiProperty({ type: Number, minimum: 0 }) runs!: number;
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'number' },
    description: 'Jobs by state.',
  })
  states!: Record<CatalogImportJobState, number>;
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'number' },
    description: 'Sum of each outcome count.',
  })
  counts!: Record<string, number>;
  @ApiProperty({ type: Number, minimum: 0 }) entries!: number;
  @ApiProperty({ type: Number, minimum: 0 }) pauses!: number;
  @ApiProperty({ type: Number, minimum: 0, description: 'Sum for finished jobs' })
  durationSeconds!: number;
}

/** Documents the daily job statistics. */
export class CatalogJobDailyDto implements CatalogJobDaily {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: () => [CatalogJobDayDto] }) days!: CatalogJobDayDto[];
}

/** Documents the queue counts of one category. */
export class CatalogImportQueueCategoryDto implements CatalogImportQueueCategory {
  @ApiProperty({ enum: Category, enumName: 'Category' }) category!: Category;
  @ApiProperty({ type: Number, minimum: 0 }) pending!: number;
  @ApiProperty({ type: Number, minimum: 0 }) imported!: number;
  @ApiProperty({ type: Number, minimum: 0 }) skipped!: number;
  @ApiProperty({ type: Number, minimum: 0 }) missing!: number;
  @ApiProperty({ type: Number, minimum: 0, description: 'Pending new releases' })
  newReleasePending!: number;
}

/** Documents the import queue counts. */
export class CatalogImportQueueDto implements CatalogImportQueue {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: String, example: CatalogProvider.Tmdb }) provider!: string;
  @ApiProperty({ type: () => [CatalogImportQueueCategoryDto] })
  categories!: CatalogImportQueueCategoryDto[];
}
