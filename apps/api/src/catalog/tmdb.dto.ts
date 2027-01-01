import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDefined,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

/** Validates a TMDB genre or keyword. Only the ID has a stable meaning. */
export class TmdbIdDto {
  @IsInt()
  @Min(1)
  id!: number;
}

/** Validates one entry of a genre dictionary. */
export class TmdbGenreDto extends TmdbIdDto {
  @IsString()
  name!: string;
}

/** Validates the genre dictionary of one kind. */
export class TmdbGenreListDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TmdbGenreDto)
  genres!: TmdbGenreDto[];
}

/** Validates the texts of one translation. TMDB omits a text or leaves it empty. */
export class TmdbTranslationDataDto {
  @IsOptional()
  @IsString()
  title?: string | null;

  @IsOptional()
  @IsString()
  name?: string | null;

  @IsOptional()
  @IsString()
  overview?: string | null;
}

/** Validates one translation of a record. */
export class TmdbTranslationDto {
  @IsString()
  iso_639_1!: string;

  @IsOptional()
  @IsString()
  iso_3166_1?: string | null;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => TmdbTranslationDataDto)
  data!: TmdbTranslationDataDto;
}

/** Validates the appended translations. */
export class TmdbTranslationsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TmdbTranslationDto)
  translations!: TmdbTranslationDto[];
}

/** Validates the appended external IDs. */
export class TmdbExternalIdsDto {
  @IsOptional()
  @IsString()
  imdb_id?: string | null;
}

/** Validates the appended keywords: `keywords` for a film and `results` for a series. */
export class TmdbKeywordsDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TmdbIdDto)
  keywords?: TmdbIdDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TmdbIdDto)
  results?: TmdbIdDto[];
}

/** Validates the film collection of a record. */
export class TmdbCollectionDto extends TmdbIdDto {}

/** Validates one production country. */
export class TmdbProductionCountryDto {
  @IsOptional()
  @IsString()
  iso_3166_1?: string | null;
}

/** Validates one other name of a record. */
export class TmdbAlternativeTitleDto {
  @IsOptional()
  @IsString()
  iso_3166_1?: string | null;

  @IsOptional()
  @IsString()
  title?: string | null;
}

/** Validates the appended other names: `titles` for a film and `results` for a series. */
export class TmdbAlternativeTitlesDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TmdbAlternativeTitleDto)
  titles?: TmdbAlternativeTitleDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TmdbAlternativeTitleDto)
  results?: TmdbAlternativeTitleDto[];
}

/**
 * Validates a film or series detail. The genres and the appended parts are required: without
 * them the anime rule and the identity match give a wrong result.
 */
export class TmdbDetailDto {
  @IsInt()
  @Min(1)
  id!: number;

  @IsOptional()
  @IsBoolean()
  adult?: boolean | null;

  @IsOptional()
  @IsString()
  title?: string | null;

  @IsOptional()
  @IsString()
  name?: string | null;

  @IsOptional()
  @IsString()
  original_title?: string | null;

  @IsOptional()
  @IsString()
  original_name?: string | null;

  @IsOptional()
  @IsString()
  original_language?: string | null;

  @IsOptional()
  @IsString()
  overview?: string | null;

  @IsOptional()
  @IsString()
  poster_path?: string | null;

  @IsOptional()
  @IsString()
  release_date?: string | null;

  @IsOptional()
  @IsString()
  first_air_date?: string | null;

  @IsOptional()
  @IsNumber()
  vote_average?: number | null;

  @IsOptional()
  @IsNumber()
  vote_count?: number | null;

  @IsOptional()
  @IsNumber()
  popularity?: number | null;

  @IsOptional()
  @IsInt()
  number_of_episodes?: number | null;

  /** The production state of a series, for example `Ended`. */
  @IsOptional()
  @IsString()
  status?: string | null;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => TmdbCollectionDto)
  belongs_to_collection?: TmdbCollectionDto | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TmdbProductionCountryDto)
  production_countries?: TmdbProductionCountryDto[] | null;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TmdbIdDto)
  genres!: TmdbIdDto[];

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => TmdbTranslationsDto)
  translations!: TmdbTranslationsDto;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => TmdbExternalIdsDto)
  external_ids!: TmdbExternalIdsDto;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => TmdbKeywordsDto)
  keywords!: TmdbKeywordsDto;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => TmdbAlternativeTitlesDto)
  alternative_titles?: TmdbAlternativeTitlesDto | null;
}

/** Validates a discover or search row. It only selects the ID and gives the popularity. */
export class TmdbRowDto {
  @IsInt()
  @Min(1)
  id!: number;

  @IsOptional()
  @IsBoolean()
  adult?: boolean | null;

  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  genre_ids?: number[] | null;

  @IsOptional()
  @IsString()
  original_language?: string | null;

  @IsOptional()
  @IsNumber()
  popularity?: number | null;

  @IsOptional()
  @IsString()
  release_date?: string | null;

  @IsOptional()
  @IsString()
  first_air_date?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  vote_count?: number | null;
}

/** Validates the records that TMDB finds by an external ID. */
export class TmdbFindDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TmdbIdDto)
  movie_results!: TmdbIdDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TmdbIdDto)
  tv_results!: TmdbIdDto[];
}

/** Validates the page fields of every TMDB list. */
class TmdbPageDto {
  @IsInt()
  @Min(1)
  page!: number;

  @IsInt()
  @Min(0)
  total_pages!: number;
}

/** Validates a discover or search page. */
export class TmdbRowsPageDto extends TmdbPageDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TmdbRowDto)
  results!: TmdbRowDto[];
}

/** Validates a page of changed record IDs. */
export class TmdbChangesPageDto extends TmdbPageDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TmdbIdDto)
  results!: TmdbIdDto[];
}
