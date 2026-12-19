import {
  Category,
  LibrarySort,
  Locale,
  SortDirection,
  Status,
  type PublicLibraryCount,
} from '@filecab/contracts';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PublicEntryDto } from './public-entry.dto';

/** The most values of one repeated filter parameter. */
const MAX_LIST_VALUES = 50;

/** Reads a repeated query parameter as a list of distinct values. */
function distinctList({ value }: { value: unknown }): unknown {
  if (value === undefined) return value;

  return [...new Set([value].flat())];
}

/** Validates the search and the filters of a public library. See specs/library-api.md#public-library-pages. */
export class PublicLibraryCountQueryDto {
  @ApiProperty({ enum: Category })
  @IsEnum(Category)
  category!: Category;

  @ApiPropertyOptional({ type: String, maxLength: 200, description: 'Text in a title' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q = '';

  @ApiPropertyOptional({ enum: Status, isArray: true, description: 'Repeat for each status' })
  @IsOptional()
  @Transform(distinctList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_VALUES)
  @IsEnum(Status, { each: true })
  status: Status[] = [];

  @ApiPropertyOptional({ enum: Status, isArray: true, description: 'Repeat for each status' })
  @IsOptional()
  @Transform(distinctList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_VALUES)
  @IsEnum(Status, { each: true })
  excludeStatus: Status[] = [];

  @ApiPropertyOptional({ type: [String], description: 'Repeat for each genre key' })
  @IsOptional()
  @Transform(distinctList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_VALUES)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  genre: string[] = [];

  @ApiPropertyOptional({ type: [String], description: 'Repeat for each genre key' })
  @IsOptional()
  @Transform(distinctList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_VALUES)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  excludeGenre: string[] = [];

  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  ratingFrom?: number;

  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  ratingTo?: number;

  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 9999 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(9999)
  yearFrom?: number;

  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 9999 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(9999)
  yearTo?: number;
}

/** Validates the search, filters, sort and page of a public library. */
export class PublicLibraryPageQueryDto extends PublicLibraryCountQueryDto {
  @ApiPropertyOptional({ enum: LibrarySort, default: LibrarySort.Added })
  @IsOptional()
  @IsEnum(LibrarySort)
  sort = LibrarySort.Added;

  @ApiPropertyOptional({ enum: SortDirection, default: SortDirection.Desc })
  @IsOptional()
  @IsEnum(SortDirection)
  order = SortDirection.Desc;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    default: 1,
    description: 'A page after the last page returns the last page',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  page = 1;

  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 50, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  size = 20;

  @ApiPropertyOptional({
    enum: Locale,
    default: Locale.En,
    description: 'The locale of the displayed title and the title order',
  })
  @IsOptional()
  @IsEnum(Locale)
  locale = Locale.En;
}

/** Documents the number of shared titles for each category. */
class CategoryCountsDto {
  @ApiProperty({ type: 'integer' }) anime!: number;
  @ApiProperty({ type: 'integer' }) films!: number;
  @ApiProperty({ type: 'integer' }) tv!: number;
}

/** Documents one page of a public library. The entries use the public entry documentation. */
export class PublicLibraryPageDto {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: String }) username!: string;
  @ApiProperty({ type: [PublicEntryDto] }) entries!: PublicEntryDto[];
  @ApiProperty({ type: 'integer' }) page!: number;
  @ApiProperty({ type: 'integer' }) size!: number;
  @ApiProperty({ type: 'integer', description: 'The matches before pagination' }) total!: number;
  @ApiProperty({ type: 'integer', minimum: 1 }) pages!: number;
  @ApiProperty({
    type: () => CategoryCountsDto,
    description: 'The shared titles of each category before search and filters',
  })
  counts!: CategoryCountsDto;
  @ApiProperty({
    type: [String],
    description: 'The shared genre keys of the category before search and filters',
  })
  genres!: string[];
}

/** Documents the number of matches of a public library search and filters. */
export class PublicLibraryCountDto implements PublicLibraryCount {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: 'integer' }) total!: number;
}
