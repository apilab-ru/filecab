import {
  CATALOG_ITEMS_BATCH_MAX,
  type CatalogItemsBatch,
  type CatalogItemsBatchRequest,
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

/** Documents the catalog items of one batch read. */
export class CatalogItemsBatchDto implements CatalogItemsBatch {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: () => [CatalogRecordDto] }) items!: CatalogItemsBatch['items'];
}
