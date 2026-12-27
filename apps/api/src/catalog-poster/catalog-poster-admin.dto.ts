import type {
  CatalogKinopoiskBudget,
  CatalogKinopoiskDay,
  CatalogPosterAdminStatus,
  CatalogPosterFileCounts,
  CatalogPosterStoreUsage,
  CatalogProviderPause,
} from '@filecab/contracts';
import { ApiProperty } from '@nestjs/swagger';

/** Documents the store size. */
class CatalogPosterStoreUsageDto implements CatalogPosterStoreUsage {
  @ApiProperty({ type: Number })
  usedBytes!: number;

  @ApiProperty({ type: Number })
  maxBytes!: number;

  @ApiProperty({ type: Number })
  workerMaxBytes!: number;
}

/** Documents the rows of each state. */
class CatalogPosterStateCountsDto {
  @ApiProperty({ type: Number })
  downloading!: number;

  @ApiProperty({ type: Number })
  stored!: number;
}

/** Documents the rows of each origin. */
class CatalogPosterOriginCountsDto {
  @ApiProperty({ type: Number })
  worker!: number;

  @ApiProperty({ type: Number })
  resolve!: number;
}

/** Documents the numbers of poster rows. */
class CatalogPosterFileCountsDto implements CatalogPosterFileCounts {
  @ApiProperty({ type: CatalogPosterStateCountsDto })
  states!: CatalogPosterStateCountsDto;

  @ApiProperty({ type: CatalogPosterOriginCountsDto })
  origins!: CatalogPosterOriginCountsDto;

  @ApiProperty({ type: Number })
  pinned!: number;
}

/** Documents the Kinopoisk requests of one budget day. */
class CatalogKinopoiskBudgetDto implements CatalogKinopoiskBudget {
  @ApiProperty({ type: Number })
  requestsLimit!: number;

  @ApiProperty({ type: Number })
  requestsUsed!: number;

  @ApiProperty({ type: Number })
  posterRequests!: number;

  @ApiProperty({ type: Boolean })
  exhausted!: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  resetAt!: string;
}

/** Documents a budget day in the history. */
class CatalogKinopoiskDayDto extends CatalogKinopoiskBudgetDto implements CatalogKinopoiskDay {
  @ApiProperty({ type: String, format: 'date', description: 'UTC date of the reset' })
  date!: string;
}

/** Documents a pause that has not ended. */
class CatalogProviderPauseDto implements CatalogProviderPause {
  @ApiProperty({ type: String })
  provider!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  pausedUntil!: string;
}

/** Documents the state of the poster worker and the poster store. */
export class CatalogPosterAdminStatusDto implements CatalogPosterAdminStatus {
  @ApiProperty({ enum: [1] })
  schemaVersion!: 1;

  @ApiProperty({ type: CatalogPosterStoreUsageDto })
  store!: CatalogPosterStoreUsageDto;

  @ApiProperty({ type: CatalogPosterFileCountsDto })
  files!: CatalogPosterFileCountsDto;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastRunAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  nextRunAt!: string | null;

  @ApiProperty({ type: CatalogKinopoiskBudgetDto, nullable: true })
  kinopoiskToday!: CatalogKinopoiskBudgetDto | null;

  @ApiProperty({ type: [CatalogKinopoiskDayDto], description: 'Last 30 days, oldest first' })
  kinopoiskDays!: CatalogKinopoiskDayDto[];

  @ApiProperty({ type: [CatalogProviderPauseDto] })
  pauses!: CatalogProviderPauseDto[];
}
