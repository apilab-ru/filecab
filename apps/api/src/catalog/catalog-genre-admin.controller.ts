import type {
  GenreMappingChangeResponse,
  GenreRefreshResponse,
  GenreReviewResponse,
} from '@filecab/contracts';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorDto } from '../http/openapi.dto';
import { RequestDtoPipe } from '../http/validation';
import {
  CatalogGenreConflictResolveDto,
  CatalogGenreMappingActionDto,
  CatalogGenreMappingChangeResponseDto,
  CatalogGenreRefreshRequestDto,
  CatalogGenreRefreshResponseDto,
  CatalogGenreReviewQueryDto,
  CatalogGenreReviewResponseDto,
} from './catalog-genre.dto';
import { CatalogGenreService } from './catalog-genre.service';
import { CatalogOperatorGuard } from './catalog-operator';

/** Protects genre refresh and mapping review with the configured operator allowlist. */
@ApiTags('Catalog administration')
@ApiBearerAuth()
@UseGuards(CatalogOperatorGuard)
@Controller('catalog/admin/genres')
export class CatalogGenreAdminController {
  constructor(@Inject(CatalogGenreService) private readonly genres: CatalogGenreService) {}

  @Post('refresh')
  @ApiOperation({
    summary: 'Refresh one provider genre list (operator only; no sign-in in development)',
    description:
      'Requires an authenticated account ID in CATALOG_OPERATOR_ACCOUNT_IDS. Unknown provider genres and conflicting canonical keys are preserved for review.',
  })
  @ApiResponse({ status: 200, type: CatalogGenreRefreshResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorDto, description: 'Catalog operator access required' })
  @ApiResponse({
    status: 429,
    type: ApiErrorDto,
    description: 'Provider or local refresh budget exceeded',
  })
  @ApiResponse({
    status: 502,
    type: ApiErrorDto,
    description: 'Provider genre response was invalid',
  })
  @ApiResponse({
    status: 503,
    type: ApiErrorDto,
    description: 'Provider genre operation unavailable',
  })
  @ApiResponse({ status: 504, type: ApiErrorDto, description: 'Provider genre request timed out' })
  async refresh(
    @Body(new RequestDtoPipe(CatalogGenreRefreshRequestDto)) body: CatalogGenreRefreshRequestDto,
  ): Promise<GenreRefreshResponse> {
    return this.genres.refresh(body.provider, body.locale);
  }

  @Get('review')
  @ApiOperation({
    summary:
      'Read genre mappings and unresolved conflicts (operator only; no sign-in in development)',
    description: 'This route is read-only and does not refresh or resolve provider mappings.',
  })
  @ApiQuery({ name: 'provider', type: String, required: false })
  @ApiQuery({ name: 'includeVerified', enum: ['true', 'false'], required: false })
  @ApiResponse({ status: 200, type: CatalogGenreReviewResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorDto, description: 'Catalog operator access required' })
  async review(
    @Query(new RequestDtoPipe(CatalogGenreReviewQueryDto)) query: CatalogGenreReviewQueryDto,
  ): Promise<GenreReviewResponse> {
    return this.genres.review(query.provider, query.includeVerified === 'true');
  }

  @Post('conflicts/:conflictId/resolve')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Resolve one genre mapping conflict (operator only; no sign-in in development)',
    description:
      'Also closes the other open conflicts of the same provider genre. Sends no provider requests and publishes no library entries.',
  })
  @ApiResponse({ status: 200, type: CatalogGenreMappingChangeResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorDto, description: 'Invalid action or genre key' })
  @ApiResponse({ status: 403, type: ApiErrorDto, description: 'Catalog operator access required' })
  @ApiResponse({ status: 404, type: ApiErrorDto, description: 'Unknown conflict or genre' })
  @ApiResponse({
    status: 409,
    type: ApiErrorDto,
    description: 'Conflict is reviewed, or there is no current genre to keep',
  })
  resolve(
    @Param('conflictId') conflictId: string,
    @Body(new RequestDtoPipe(CatalogGenreConflictResolveDto)) body: CatalogGenreConflictResolveDto,
  ): Promise<GenreMappingChangeResponse> {
    return this.genres.resolveConflict(conflictId, body);
  }

  @Post('mappings/:provider/:externalId')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Verify or change one genre mapping (operator only; no sign-in in development)',
    description:
      'The verify action reads the live provider genre list with the refresh budgets. Publishes no library entries.',
  })
  @ApiResponse({ status: 200, type: CatalogGenreMappingChangeResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorDto, description: 'Invalid action or genre key' })
  @ApiResponse({ status: 403, type: ApiErrorDto, description: 'Catalog operator access required' })
  @ApiResponse({ status: 404, type: ApiErrorDto, description: 'Unknown mapping or genre' })
  @ApiResponse({
    status: 409,
    type: ApiErrorDto,
    description: 'Provider genre list does not include the external ID',
  })
  @ApiResponse({
    status: 429,
    type: ApiErrorDto,
    description: 'Provider or local refresh budget exceeded',
  })
  @ApiResponse({
    status: 502,
    type: ApiErrorDto,
    description: 'Provider genre response was invalid',
  })
  @ApiResponse({
    status: 503,
    type: ApiErrorDto,
    description: 'Provider genre operation unavailable',
  })
  @ApiResponse({ status: 504, type: ApiErrorDto, description: 'Provider genre request timed out' })
  reviewMapping(
    @Param('provider') provider: string,
    @Param('externalId') externalId: string,
    @Body(new RequestDtoPipe(CatalogGenreMappingActionDto)) body: CatalogGenreMappingActionDto,
  ): Promise<GenreMappingChangeResponse> {
    return this.genres.reviewMapping(provider, externalId, body);
  }
}
