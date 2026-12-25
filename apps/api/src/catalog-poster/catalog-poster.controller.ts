import { ApiErrorCode, type CatalogPosterResolveResponse } from '@filecab/contracts';
import {
  Controller,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { ApiException } from '../http/api-error';
import { ApiErrorDto } from '../http/openapi.dto';
import { CatalogPosterResolveResponseDto } from './catalog-poster.dto';
import { CatalogPosterService } from './catalog-poster.service';
import { PosterClientLimitGuard } from './poster-client-limit.guard';

/** Gets the stored poster file of one catalog item on request. */
@ApiTags('Catalog')
@Controller('catalog/posters')
export class CatalogPosterController {
  constructor(@Inject(CatalogPosterService) private readonly posters: CatalogPosterService) {}

  @Post(':catalogId/resolve')
  @HttpCode(200)
  @UseGuards(PosterClientLimitGuard)
  @ApiParam({ name: 'catalogId', format: 'uuid' })
  @ApiOperation({
    summary: 'Get the poster link that works in Russia',
    description:
      'Anonymous. Downloads and stores the poster when the store has no file. Limited for each address and each account.',
    security: [],
  })
  @ApiResponse({ status: 200, type: CatalogPosterResolveResponseDto })
  @ApiResponse({
    status: 202,
    description: 'The download waits in the server queue. No body.',
    headers: {
      'Retry-After': { description: 'Seconds to wait', schema: { type: 'integer' } },
    },
  })
  @ApiResponse({ status: 400, type: ApiErrorDto, description: 'Invalid catalog identity' })
  @ApiResponse({ status: 404, type: ApiErrorDto, description: 'No poster at any source' })
  @ApiResponse({ status: 429, type: ApiErrorDto, description: 'Too many resolve requests' })
  async resolve(
    @Param('catalogId', new ParseUUIDPipe({ version: 'all' })) catalogId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<CatalogPosterResolveResponse | undefined> {
    const client = new AbortController();
    // A disconnected client gives its waiting place back.
    response.once('close', () => client.abort());
    const outcome = await this.posters.resolve(catalogId.toLowerCase(), client.signal);

    if ('link' in outcome) return { schemaVersion: 1, posterUrlRu: outcome.link };

    if ('retryAfterSeconds' in outcome) {
      response.status(202).setHeader('Retry-After', String(outcome.retryAfterSeconds));

      return undefined;
    }

    throw new ApiException(404, ApiErrorCode.NotFound, 'Poster not available');
  }
}
