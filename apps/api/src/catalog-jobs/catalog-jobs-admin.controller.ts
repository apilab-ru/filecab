import {
  CatalogImportJobKind,
  CatalogImportJobState,
  CatalogJobType,
  CatalogProvider,
  type CatalogImportQueue,
  type CatalogJobDaily,
  type CatalogJobHistory,
} from '@filecab/contracts';
import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CATALOG_IMPORT_PROVIDERS } from '../catalog-import/catalog-import.dto';
import { CatalogOperatorGuard } from '../catalog/catalog-operator';
import { ApiErrorDto } from '../http/openapi.dto';
import { RequestDtoPipe } from '../http/validation';
import {
  CatalogImportQueueDto,
  CatalogImportQueueQueryDto,
  CatalogJobDailyDto,
  CatalogJobDailyQueryDto,
  CatalogJobHistoryDto,
  CatalogJobHistoryQueryDto,
} from './catalog-jobs.dto';
import { CatalogJobsService } from './catalog-jobs.service';

/** Lets catalog operators read the job history, the job statistics and the import queue. */
@ApiTags('Catalog administration')
@ApiBearerAuth()
@UseGuards(CatalogOperatorGuard)
@ApiResponse({ status: 400, type: ApiErrorDto, description: 'Invalid query' })
@ApiResponse({ status: 403, type: ApiErrorDto, description: 'Catalog operator access required' })
@Controller('catalog/admin')
export class CatalogJobsAdminController {
  constructor(@Inject(CatalogJobsService) private readonly jobs: CatalogJobsService) {}

  @Get('import/queue')
  @ApiOperation({
    summary: 'Count the import queue titles (operator only; no sign-in in development)',
    description: 'Sends no provider requests. Only TMDB has a queue.',
  })
  @ApiQuery({ name: 'provider', enum: [CatalogProvider.Tmdb], required: true })
  @ApiResponse({ status: 200, type: CatalogImportQueueDto })
  importQueue(
    @Query(new RequestDtoPipe(CatalogImportQueueQueryDto)) query: CatalogImportQueueQueryDto,
  ): Promise<CatalogImportQueue> {
    return this.jobs.importQueue(query.provider);
  }

  @Get('jobs')
  @ApiOperation({
    summary: 'List catalog jobs, newest first (operator only; no sign-in in development)',
  })
  @ApiQuery({ name: 'type', enum: CatalogJobType, required: true })
  @ApiQuery({ name: 'provider', enum: CATALOG_IMPORT_PROVIDERS, required: false })
  @ApiQuery({ name: 'kind', enum: CatalogImportJobKind, required: false })
  @ApiQuery({ name: 'state', enum: CatalogImportJobState, required: false })
  @ApiQuery({ name: 'limit', type: Number, required: false })
  @ApiQuery({ name: 'cursor', type: String, required: false })
  @ApiResponse({ status: 200, type: CatalogJobHistoryDto })
  history(
    @Query(new RequestDtoPipe(CatalogJobHistoryQueryDto)) query: CatalogJobHistoryQueryDto,
  ): Promise<CatalogJobHistory> {
    return this.jobs.history(query);
  }

  @Get('jobs/daily')
  @ApiOperation({
    summary: 'Sum catalog jobs for each UTC day (operator only; no sign-in in development)',
  })
  @ApiQuery({ name: 'type', enum: CatalogJobType, required: true })
  @ApiQuery({ name: 'provider', enum: CATALOG_IMPORT_PROVIDERS, required: false })
  @ApiQuery({ name: 'days', type: Number, required: false })
  @ApiResponse({ status: 200, type: CatalogJobDailyDto })
  daily(
    @Query(new RequestDtoPipe(CatalogJobDailyQueryDto)) query: CatalogJobDailyQueryDto,
  ): Promise<CatalogJobDaily> {
    return this.jobs.daily(query);
  }
}
