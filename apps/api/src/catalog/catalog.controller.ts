import {
  ApiErrorCode,
  Category,
  type CatalogCapabilities,
  type CatalogRecord,
  type CatalogSearchResponse,
  type GenreResponse,
} from '@filecab/contracts';
import { Controller, Get, Inject, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { LocalCatalogSearchService } from '../catalog-search/local-catalog-search.service';
import { ApiException } from '../http/api-error';
import { ApiErrorDto } from '../http/openapi.dto';
import { RequestDtoPipe } from '../http/validation';
import { CatalogGenreResponseDto } from './catalog-genre.dto';
import { CatalogGenreService } from './catalog-genre.service';
import {
  CatalogCapabilitiesDto,
  CatalogProviderDetailsQueryDto,
  CatalogRecordDto,
  CatalogSearchRequestDto,
  CatalogSearchResponseDto,
} from './catalog.dto';
import { CatalogSearchService } from './catalog-search.service';
import { publicRecord } from './public-record';

/** Exposes public provider-independent catalog discovery and identity reads. */
@ApiTags('Catalog')
@ApiResponse({ status: 400, type: ApiErrorDto, description: 'Invalid catalog identity' })
@ApiResponse({ status: 404, type: ApiErrorDto, description: 'Catalog record not found' })
@ApiResponse({ status: 409, type: ApiErrorDto, description: 'Provider reference conflict' })
@Controller('catalog')
export class CatalogController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(CatalogSearchService) private readonly catalog: CatalogSearchService,
    @Inject(CatalogGenreService) private readonly genres: CatalogGenreService,
    @Inject(LocalCatalogSearchService) private readonly local: LocalCatalogSearchService,
  ) {}

  @Get('capabilities')
  @ApiOperation({
    summary: 'Read the catalog search defaults, the local search and active adapter capabilities',
    description:
      'The local entry in providers describes the search of the catalog database. It is always available and is the default of each category. The other entries are verified, wired adapters.',
  })
  @ApiResponse({ status: 200, type: CatalogCapabilitiesDto })
  capabilities(): CatalogCapabilities {
    return this.local.capabilities();
  }

  @Get('genres')
  @ApiOperation({
    summary: 'Read stable catalog genres without changing provider state',
    description:
      'Public, read-only genre list with Russian and English labels. Snapshots keep only genre keys; clients map them with this list. Refresh is available only through operator administration.',
  })
  @ApiResponse({ status: 200, type: CatalogGenreResponseDto })
  genresRead(): Promise<GenreResponse> {
    return this.genres.publicGenres();
  }

  @Get('search')
  @ApiQuery({ name: 'category', enum: Category, required: true })
  @ApiQuery({ name: 'provider', type: String, required: false })
  @ApiQuery({ name: 'query', type: String, required: true })
  @ApiQuery({ name: 'locale', enum: ['en', 'ru'], required: true })
  @ApiQuery({ name: 'page', type: Number, required: true, minimum: 1 })
  @ApiQuery({ name: 'pageSize', type: Number, required: true, minimum: 1, maximum: 50 })
  @ApiQuery({ name: 'filters', type: String, required: false })
  @ApiQuery({ name: 'order', type: String, required: false })
  @ApiOperation({
    summary: 'Search the local catalog or one selected catalog provider',
    description:
      'GET /api/v1/catalog/search. Without a provider, the search reads the catalog database and gives an exact total. When page 1 has no result, it searches the default provider of the category one time. If that provider fails, the empty page has the limitation upstream-unavailable. An explicit provider is searched directly. Filters may be supplied as a JSON-encoded query value. Unsupported capabilities fail instead of being ignored.',
  })
  @ApiResponse({ status: 200, type: CatalogSearchResponseDto })
  @ApiResponse({ status: 502, type: ApiErrorDto, description: 'Provider response was invalid' })
  @ApiResponse({ status: 503, type: ApiErrorDto, description: 'Selected provider unavailable' })
  async search(
    @Query(new RequestDtoPipe(CatalogSearchRequestDto)) input: CatalogSearchRequestDto,
  ): Promise<CatalogSearchResponse> {
    const response = await this.local.search(input);

    return { ...response, results: response.results.map(publicRecord) };
  }

  @Get('items/:catalogId')
  @ApiParam({ name: 'catalogId', format: 'uuid' })
  @ApiOperation({
    summary: 'Read normalized catalog details by internal catalog ID',
    description: 'GET /api/v1/catalog/items/{catalogId}.',
  })
  @ApiResponse({ status: 200, type: CatalogRecordDto })
  async details(
    @Param('catalogId', new ParseUUIDPipe({ version: 'all' })) catalogId: string,
  ): Promise<CatalogRecord> {
    const item = await this.auth.database.catalogItem.findUnique({ where: { id: catalogId } });

    if (!item) throw new ApiException(404, ApiErrorCode.NotFound, 'Catalog record not found');

    return {
      schemaVersion: 1,
      catalogId: item.id,
      category: item.category as Category,
      granularity: item.granularity as CatalogRecord['granularity'],
      snapshot: item.snapshot as unknown as CatalogRecord['snapshot'],
    };
  }

  @Get('providers/:source/:id')
  @ApiParam({ name: 'source', type: String, example: 'smotret' })
  @ApiParam({ name: 'id', type: String, example: '30414' })
  @ApiQuery({ name: 'locale', enum: ['en', 'ru'], required: true })
  @ApiOperation({
    summary: 'Resolve provider details and persist a stable internal catalog identity',
    description:
      'GET /api/v1/catalog/providers/{source}/{id}?locale=en. Only enabled adapters and their documented reference sources are accepted. Encode the slash of a TMDB ID, for example movie%2F603.',
  })
  @ApiResponse({ status: 200, type: CatalogRecordDto })
  @ApiResponse({ status: 400, type: ApiErrorDto, description: 'Unsupported provider reference' })
  @ApiResponse({ status: 404, type: ApiErrorDto, description: 'Provider record not found' })
  @ApiResponse({ status: 409, type: ApiErrorDto, description: 'Provider reference is ambiguous' })
  @ApiResponse({ status: 429, type: ApiErrorDto, description: 'Provider request budget exceeded' })
  @ApiResponse({ status: 502, type: ApiErrorDto, description: 'Provider response was invalid' })
  @ApiResponse({ status: 503, type: ApiErrorDto, description: 'Provider operation unavailable' })
  @ApiResponse({ status: 504, type: ApiErrorDto, description: 'Provider request timed out' })
  async providerDetails(
    @Param('source') source: string,
    @Param('id') id: string,
    @Query(new RequestDtoPipe(CatalogProviderDetailsQueryDto))
    query: CatalogProviderDetailsQueryDto,
  ): Promise<CatalogRecord> {
    return publicRecord(await this.catalog.resolveReference(source, id, query.locale));
  }

  @Get('provider-items/:provider/:id')
  @ApiParam({ name: 'provider', type: String, example: 'smotret' })
  @ApiParam({ name: 'id', type: String, example: '30414' })
  @ApiQuery({ name: 'locale', enum: ['en', 'ru'], required: true })
  @ApiOperation({
    summary: 'Read provider-owned details and persist a stable internal catalog identity',
    description:
      'GET /api/v1/catalog/provider-items/{provider}/{id}?locale=en. This operation uses the provider detail contract and does not accept an internal catalog ID.',
  })
  @ApiResponse({ status: 200, type: CatalogRecordDto })
  @ApiResponse({ status: 400, type: ApiErrorDto, description: 'Invalid provider record ID' })
  @ApiResponse({ status: 404, type: ApiErrorDto, description: 'Provider record not found' })
  @ApiResponse({ status: 429, type: ApiErrorDto, description: 'Provider request budget exceeded' })
  @ApiResponse({ status: 502, type: ApiErrorDto, description: 'Provider response was invalid' })
  @ApiResponse({ status: 503, type: ApiErrorDto, description: 'Provider details are unavailable' })
  @ApiResponse({ status: 504, type: ApiErrorDto, description: 'Provider request timed out' })
  async providerItem(
    @Param('provider') provider: string,
    @Param('id') id: string,
    @Query(new RequestDtoPipe(CatalogProviderDetailsQueryDto))
    query: CatalogProviderDetailsQueryDto,
  ): Promise<CatalogRecord> {
    return publicRecord(await this.catalog.details(provider, id, query.locale));
  }

  @Get('references/:source/:id')
  @ApiParam({ name: 'source', type: String, example: 'imdb' })
  @ApiParam({ name: 'id', type: String, example: 'tt0133093' })
  @ApiOperation({
    summary: 'Resolve an exact provider reference to normalized catalog details',
    description:
      'GET /api/v1/catalog/references/{source}/{id}. The string ID is matched exactly, including leading zeros. Encode the slash of a TMDB ID, for example movie%2F603.',
  })
  @ApiResponse({ status: 200, type: CatalogRecordDto })
  async resolveReference(
    @Param('source') source: string,
    @Param('id') id: string,
  ): Promise<CatalogRecord> {
    const reference = await this.auth.database.catalogReference.findUnique({
      where: { source_externalId: { source, externalId: id } },
      include: { catalog: true },
    });

    if (!reference)
      throw new ApiException(404, ApiErrorCode.NotFound, 'Catalog reference not found');

    return {
      schemaVersion: 1,
      catalogId: reference.catalog.id,
      category: reference.catalog.category as Category,
      granularity: reference.catalog.granularity as CatalogRecord['granularity'],
      snapshot: reference.catalog.snapshot as unknown as CatalogRecord['snapshot'],
    };
  }
}
