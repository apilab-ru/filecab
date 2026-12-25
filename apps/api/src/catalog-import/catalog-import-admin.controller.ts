import type { CatalogImportStatus } from '@filecab/contracts';
import { Body, Controller, Get, HttpCode, Inject, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CatalogOperatorGuard } from '../catalog/catalog-operator';
import { ApiErrorDto } from '../http/openapi.dto';
import { RequestDtoPipe } from '../http/validation';
import {
  CATALOG_IMPORT_PROVIDERS,
  CatalogImportProviderDto,
  CatalogImportStatusDto,
} from './catalog-import.dto';
import { CatalogImportService } from './catalog-import.service';

/** Lets catalog operators start and read the import job of a provider. */
@ApiTags('Catalog administration')
@ApiBearerAuth()
@UseGuards(CatalogOperatorGuard)
@ApiResponse({ status: 400, type: ApiErrorDto, description: 'Unknown provider' })
@ApiResponse({ status: 403, type: ApiErrorDto, description: 'Catalog operator access required' })
@Controller('catalog/admin/import')
export class CatalogImportAdminController {
  constructor(@Inject(CatalogImportService) private readonly imports: CatalogImportService) {}

  @Get()
  @ApiOperation({
    summary: 'Read the latest import job (operator only; no sign-in in development)',
  })
  @ApiQuery({ name: 'provider', enum: CATALOG_IMPORT_PROVIDERS, required: true })
  @ApiResponse({ status: 200, type: CatalogImportStatusDto })
  status(
    @Query(new RequestDtoPipe(CatalogImportProviderDto)) query: CatalogImportProviderDto,
  ): Promise<CatalogImportStatus> {
    return this.imports.status(query.provider);
  }

  @Post()
  @HttpCode(202)
  @ApiOperation({
    summary: 'Start an import job (operator only; no sign-in in development)',
    description:
      'Fills the local catalog: the first TMDB scan or a full Smotret import. When a job of the provider is active, the route returns it, and a waiting job continues at once. After a failed TMDB scan, a new job continues from the stored queue and reads the failed titles again.',
  })
  @ApiBody({ type: CatalogImportProviderDto })
  @ApiResponse({ status: 202, type: CatalogImportStatusDto })
  @ApiResponse({ status: 503, type: ApiErrorDto, description: 'The provider import is disabled' })
  start(
    @Body(new RequestDtoPipe(CatalogImportProviderDto)) body: CatalogImportProviderDto,
  ): Promise<CatalogImportStatus> {
    return this.imports.start(body.provider);
  }
}
