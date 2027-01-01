import type {
  CatalogBatchItem,
  CatalogItemsBatch,
  Category,
  ReleaseState,
} from '@filecab/contracts';
import { Body, Controller, HttpCode, Inject, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuthGuard } from '../auth/auth.guard';
import { DATABASE_CLIENT } from '../database/database.token';
import type { PrismaClient } from '../generated/prisma/client';
import { ApiErrorDto } from '../http/openapi.dto';
import { RequestDtoPipe } from '../http/validation';
import { CatalogItemsBatchDto, CatalogItemsBatchRequestDto } from './catalog-items-batch.dto';

/** Reads the snapshots of several catalog items for quick marking. Signed-in users only. */
@ApiTags('Catalog')
@ApiBearerAuth()
@ApiCookieAuth()
@ApiResponse({ status: 401, type: ApiErrorDto, description: 'Authentication required' })
@UseGuards(AuthGuard)
@Controller('catalog')
export class CatalogItemsBatchController {
  constructor(@Inject(DATABASE_CLIENT) private readonly database: PrismaClient) {}

  @Post('items/batch')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Read the snapshots and release states of at most 50 catalog items',
    description:
      'POST /api/v1/catalog/items/batch. Returns the items in the request order, each ID one time. An unknown ID gives no result. The response has no private data and no vote or viewer counts.',
  })
  @ApiBody({ type: CatalogItemsBatchRequestDto })
  @ApiResponse({ status: 200, type: CatalogItemsBatchDto })
  @ApiResponse({ status: 400, type: ApiErrorDto, description: 'Invalid or too many catalog IDs' })
  async batch(
    @Body(new RequestDtoPipe(CatalogItemsBatchRequestDto)) body: CatalogItemsBatchRequestDto,
  ): Promise<CatalogItemsBatch> {
    const ids = [...new Set(body.catalogIds.map((id) => id.toLowerCase()))];
    const rows = await this.database.catalogItem.findMany({
      where: { id: { in: ids } },
      select: { id: true, category: true, granularity: true, releaseState: true, snapshot: true },
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    const items = ids.flatMap((id): CatalogBatchItem[] => {
      const row = byId.get(id);

      if (!row) return [];

      return [
        {
          schemaVersion: 1,
          catalogId: row.id,
          category: row.category as Category,
          granularity: row.granularity as CatalogBatchItem['granularity'],
          releaseState: row.releaseState as ReleaseState | null,
          snapshot: row.snapshot as unknown as CatalogBatchItem['snapshot'],
        },
      ];
    });

    return { schemaVersion: 1, items };
  }
}
