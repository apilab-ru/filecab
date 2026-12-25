import type { CatalogPosterResolveResponse } from '@filecab/contracts';
import { ApiProperty } from '@nestjs/swagger';

/** Documents the resolved Russia poster link. */
export class CatalogPosterResolveResponseDto implements CatalogPosterResolveResponse {
  @ApiProperty({ type: Number, enum: [1] })
  schemaVersion!: 1;

  @ApiProperty({
    type: String,
    description: 'A Kinopoisk URL, or a stored file path relative to the API origin',
    example: '/posters/11111111-1111-4111-8111-111111111111.jpg',
  })
  posterUrlRu!: string;
}
