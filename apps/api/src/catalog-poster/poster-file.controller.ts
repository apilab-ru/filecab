import { ApiErrorCode } from '@filecab/contracts';
import { Controller, Get, Inject, Param, Res } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { ApiException } from '../http/api-error';
import { ApiErrorDto } from '../http/openapi.dto';
import { CatalogPosterService } from './catalog-poster.service';
import { catalogIdOfFile } from './poster-id';

/** A stored file stays in browser caches for 30 days. */
const FILE_CACHE_CONTROL = 'public, max-age=2592000';

/** Serves stored poster files outside the API version, so that stored links stay valid. */
@ApiTags('Catalog')
@Controller('posters')
export class PosterFileController {
  constructor(@Inject(CatalogPosterService) private readonly posters: CatalogPosterService) {}

  @Get(':file')
  @ApiParam({ name: 'file', example: '11111111-1111-4111-8111-111111111111.jpg' })
  @ApiOperation({
    summary: 'Read a stored poster file',
    description:
      'Anonymous. GET /posters/{catalogId}.jpg. The content type is the source format. A missing file returns 404; then send a resolve request.',
    security: [],
  })
  @ApiResponse({ status: 200, description: 'The image' })
  @ApiResponse({ status: 404, type: ApiErrorDto, description: 'The store has no such file' })
  async file(@Param('file') file: string, @Res() response: Response): Promise<void> {
    const catalogId = catalogIdOfFile(file);
    const image = catalogId ? await this.posters.file(catalogId) : null;

    // Errors keep the default `Cache-Control: no-store` of the HTTP boundary.
    if (!image) throw new ApiException(404, ApiErrorCode.NotFound, 'Poster not available');

    response.setHeader('Cache-Control', FILE_CACHE_CONTROL);
    response.setHeader('Content-Type', image.contentType);
    response.send(Buffer.from(image.bytes));
  }
}
