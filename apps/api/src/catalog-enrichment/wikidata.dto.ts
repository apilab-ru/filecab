import { Type } from 'class-transformer';
import {
  IsArray,
  IsDefined,
  IsObject,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

/** Validates one value of a SPARQL binding. */
export class SparqlValueDto {
  @IsString() value!: string;
}

/** Validates one row of the MyAnimeList ID query. */
export class WikidataBindingDto {
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => SparqlValueDto)
  mal!: SparqlValueDto;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => SparqlValueDto)
  item!: SparqlValueDto;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => SparqlValueDto)
  article?: SparqlValueDto;
}

/** Validates the result rows of a SPARQL response. */
export class WikidataResultsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WikidataBindingDto)
  bindings!: WikidataBindingDto[];
}

/** Validates a SPARQL JSON response. */
export class WikidataResponseDto {
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => WikidataResultsDto)
  results!: WikidataResultsDto;
}
