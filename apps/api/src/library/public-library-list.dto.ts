import {
  PublicLibrarySort,
  type PublicLibraryList,
  type PublicLibrarySummary,
} from '@filecab/contracts';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/** Validates the search, the order and the page of the public libraries list. */
export class PublicLibraryListQueryDto {
  @ApiPropertyOptional({ type: String, maxLength: 32, description: 'Text in the username' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  query = '';

  @ApiPropertyOptional({ enum: PublicLibrarySort, default: PublicLibrarySort.Updated })
  @IsOptional()
  @IsEnum(PublicLibrarySort)
  sort = PublicLibrarySort.Updated;

  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 10_000, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  page = 1;
}

/** Documents the number of shared titles for each category. */
class PublicLibraryCountsDto {
  @ApiProperty({ type: 'integer' }) anime!: number;
  @ApiProperty({ type: 'integer' }) films!: number;
  @ApiProperty({ type: 'integer' }) tv!: number;
}

/** Documents the title that the owner watches now. */
class PublicLibraryWatchingDto {
  @ApiProperty({ type: String }) userTitle!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  titles!: Record<string, string>;
}

/** Documents the two poster links of one title. */
class PublicPosterLinksDto {
  @ApiProperty({ type: String, nullable: true }) posterUrl!: string | null;
  @ApiProperty({ type: String, nullable: true }) posterUrlRu!: string | null;
}

/** Documents one library of the public libraries list. */
class PublicLibrarySummaryDto implements PublicLibrarySummary {
  @ApiProperty({ type: String, example: 'anna' }) username!: string;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
  @ApiProperty({ type: () => PublicLibraryCountsDto }) counts!: PublicLibraryCountsDto;
  @ApiProperty({ type: [PublicPosterLinksDto], maxItems: 5 }) posters!: PublicPosterLinksDto[];
  @ApiProperty({ type: () => PublicLibraryWatchingDto, nullable: true })
  watching!: PublicLibraryWatchingDto | null;
}

/** Documents one page of the public libraries. */
export class PublicLibraryListDto implements PublicLibraryList {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: [PublicLibrarySummaryDto] }) libraries!: PublicLibrarySummaryDto[];
  @ApiProperty({ type: 'integer' }) page!: number;
  @ApiProperty({ type: Boolean }) hasMore!: boolean;
}
