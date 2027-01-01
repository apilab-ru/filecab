import {
  CATALOG_ITEMS_BATCH_MAX,
  type CatalogBatchItem,
  type CatalogItemsBatch,
  type CatalogItemsBatchRequest,
  ReleaseState,
} from '@filecab/contracts';
import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsUUID } from 'class-validator';
import { CatalogRecordDto } from '../catalog/catalog.dto';

/** Names the catalog items of one batch read. */
export class CatalogItemsBatchRequestDto implements CatalogItemsBatchRequest {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    maxItems: CATALOG_ITEMS_BATCH_MAX,
    description: 'Catalog IDs. The response keeps this order.',
  })
  @IsArray()
  @ArrayMaxSize(CATALOG_ITEMS_BATCH_MAX)
  @IsUUID('all', { each: true })
  catalogIds!: string[];
}

/** Documents one catalog item of a batch read. */
export class CatalogBatchItemDto extends CatalogRecordDto implements CatalogBatchItem {
  @ApiProperty({ enum: ReleaseState, nullable: true }) releaseState!: ReleaseState | null;
}

/** Documents the catalog items of one batch read. */
export class CatalogItemsBatchDto implements CatalogItemsBatch {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: () => [CatalogBatchItemDto] }) items!: CatalogItemsBatch['items'];
}
