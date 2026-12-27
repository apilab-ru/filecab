import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type {
  Genre,
  GenreConflictResolveRequest,
  GenreMappingChangeResponse,
  GenreMappingConflict,
  GenreMappingReview,
  GenreMappingReviewRequest,
  GenreRefreshResponse,
  GenreReviewResponse,
  GenreLabels,
  GenreResponse,
} from '@filecab/contracts';
import { Category, GenreConflictAction, GenreMappingAction, Locale } from '@filecab/contracts';
import { Type } from 'class-transformer';
import { GenreLabelsDto } from '../library/response.dto';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

/** Validates a provider genre label before adding server-owned provenance. */
export class CatalogGenreLabelInputDto {
  @ApiProperty({ type: String, maxLength: 16 })
  @IsString()
  @MaxLength(16)
  language!: string;

  @ApiProperty({ type: String, maxLength: 200 })
  @IsString()
  @MaxLength(200)
  text!: string;
}

/** Validates one provider identity and its localized labels. */
export class CatalogGenreInputDto {
  @ApiProperty({ type: String, maxLength: 200 })
  @IsString()
  @MaxLength(200)
  externalId!: string;

  @ApiProperty({ type: [CatalogGenreLabelInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CatalogGenreLabelInputDto)
  labels!: CatalogGenreLabelInputDto[];
}

/** Validates a bounded normalized provider genre list. */
export class CatalogGenreProviderResponseDto {
  @ApiProperty({ type: Number, enum: [1] })
  @IsInt()
  @Min(1)
  @Max(1)
  schemaVersion!: 1;

  @ApiProperty({ type: [CatalogGenreInputDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CatalogGenreInputDto)
  genres!: CatalogGenreInputDto[];
}

/** Validates the protected refresh request without allowing adapter selection by URL. */
export class CatalogGenreRefreshRequestDto {
  @ApiProperty({ type: String, maxLength: 100 })
  @IsString()
  @MaxLength(100)
  provider!: string;

  @ApiProperty({ enum: Locale })
  @IsEnum(Locale)
  locale!: Locale;
}

/** Validates an optional provider namespace filter on the operator review route. */
export class CatalogGenreReviewQueryDto {
  @ApiPropertyOptional({ type: String, maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  provider?: string;

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  includeVerified?: 'true' | 'false';
}

/** Validates a conflict resolution. */
export class CatalogGenreConflictResolveDto implements GenreConflictResolveRequest {
  @ApiProperty({ enum: GenreConflictAction })
  @IsEnum(GenreConflictAction)
  action!: GenreConflictAction;

  @ApiPropertyOptional({ type: String, maxLength: 200, description: 'Required for map' })
  @ValidateIf((body: CatalogGenreConflictResolveDto) => body.action === GenreConflictAction.Map)
  @IsString()
  @MaxLength(200)
  genreKey?: string;
}

/** Validates a mapping review. */
export class CatalogGenreMappingActionDto implements GenreMappingReviewRequest {
  @ApiProperty({ enum: GenreMappingAction })
  @IsEnum(GenreMappingAction)
  action!: GenreMappingAction;

  @ApiPropertyOptional({ type: String, maxLength: 200, description: 'Required for map' })
  @ValidateIf((body: CatalogGenreMappingActionDto) => body.action === GenreMappingAction.Map)
  @IsString()
  @MaxLength(200)
  genreKey?: string;
}

/** Documents the stable public genre model. */
export class CatalogGenreDto implements Genre {
  @ApiProperty({ type: String, format: 'uuid' }) genreId!: string;
  @ApiProperty({ type: String }) key!: string;
  @ApiProperty({ type: () => GenreLabelsDto }) labels!: GenreLabels;
  @ApiPropertyOptional({ enum: Category, isArray: true }) categories?: Genre['categories'];
}

/** Documents read-only localized genre results. */
export class CatalogGenreResponseDto implements GenreResponse {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: [CatalogGenreDto] }) genres!: Genre[];
}

/** Documents one unresolved provider-to-catalog genre mapping. */
export class CatalogGenreMappingReviewDto implements GenreMappingReview {
  @ApiProperty({ type: String }) provider!: string;
  @ApiProperty({ type: String }) externalId!: string;
  @ApiProperty({ type: String, format: 'uuid' }) genreId!: string;
  @ApiProperty({ type: () => GenreLabelsDto }) labels!: GenreLabels;
  @ApiProperty({ type: 'object', additionalProperties: true })
  provenance!: GenreMappingReview['provenance'];
  @ApiProperty({ type: Boolean }) verified!: boolean;
}

/** Documents retained crosswalk conflicts without provider payload details. */
export class CatalogGenreMappingConflictDto implements GenreMappingConflict {
  @ApiProperty({ type: String, format: 'uuid' }) conflictId!: string;
  @ApiProperty({ type: String }) provider!: string;
  @ApiProperty({ type: String }) externalId!: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) currentGenreId!: string | null;
  @ApiProperty({ type: String }) proposedKey!: string;
  @ApiProperty({ type: () => GenreLabelsDto }) labels!: GenreLabels;
  @ApiProperty({ type: 'object', additionalProperties: true })
  provenance!: GenreMappingConflict['provenance'];
  @ApiProperty({ type: String, enum: ['target-missing', 'mapping-change'] })
  reason!: GenreMappingConflict['reason'];
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
}

/** Documents a protected refresh result, including conflicts for review. */
export class CatalogGenreRefreshResponseDto implements GenreRefreshResponse {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: String }) provider!: string;
  @ApiProperty({ enum: Locale }) locale!: Locale;
  @ApiProperty({ type: Number, minimum: 0 }) imported!: number;
  @ApiProperty({ type: Number, minimum: 0 }) unresolved!: number;
  @ApiProperty({ type: [CatalogGenreMappingConflictDto] }) conflicts!: GenreMappingConflict[];
}

/** Documents operator-only review of unknown mappings and crosswalk conflicts. */
export class CatalogGenreReviewResponseDto implements GenreReviewResponse {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: [CatalogGenreMappingReviewDto] }) mappings!: GenreMappingReview[];
  @ApiProperty({ type: [CatalogGenreMappingConflictDto] }) conflicts!: GenreMappingConflict[];
}

/** Documents the mapping after an operator action. */
export class CatalogGenreMappingChangeResponseDto implements GenreMappingChangeResponse {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: () => CatalogGenreMappingReviewDto }) mapping!: GenreMappingReview;
  @ApiProperty({ type: Boolean }) entriesStale!: boolean;
}
