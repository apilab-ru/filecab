import type { CatalogEnrichmentStatus } from '@filecab/contracts';
import { Controller, Get, HttpCode, Inject, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CatalogOperatorGuard } from '../catalog/catalog-operator';
import { ApiErrorDto } from '../http/openapi.dto';
import { CatalogEnrichmentRunner } from './catalog-enrichment-runner';
import { CatalogEnrichmentStatusDto } from './catalog-enrichment.dto';

/** Lets catalog operators start, stop and read the English description job. */
@ApiTags('Catalog administration')
@ApiBearerAuth()
@UseGuards(CatalogOperatorGuard)
@ApiResponse({ status: 403, type: ApiErrorDto, description: 'Catalog operator access required' })
@Controller('catalog/admin/enrichment')
export class CatalogEnrichmentAdminController {
  constructor(@Inject(CatalogEnrichmentRunner) private readonly runner: CatalogEnrichmentRunner) {}

  @Get()
  @ApiOperation({
    summary: 'Read the latest English description job (operator only; no sign-in in development)',
  })
  @ApiResponse({ status: 200, type: CatalogEnrichmentStatusDto })
  status(): Promise<CatalogEnrichmentStatus> {
    return this.runner.status();
  }

  @Post()
  @HttpCode(202)
  @ApiOperation({
    summary: 'Start an English description job (operator only; no sign-in in development)',
    description:
      'Adds English Wikipedia descriptions to Smotret series with a MyAnimeList reference. Linked library entries receive the new metadata. When a job is active, the route returns it, and a waiting job continues at once.',
  })
  @ApiResponse({ status: 202, type: CatalogEnrichmentStatusDto })
  start(): Promise<CatalogEnrichmentStatus> {
    return this.runner.start();
  }

  @Post('stop')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Stop the active English description job (operator only; no sign-in in development)',
    description:
      'Sets the queued or running job to cancelled and keeps its counts. A running job stops after its current series. Without an active job, the route changes nothing and returns the latest job.',
  })
  @ApiResponse({ status: 200, type: CatalogEnrichmentStatusDto })
  stop(): Promise<CatalogEnrichmentStatus> {
    return this.runner.stop();
  }
}
