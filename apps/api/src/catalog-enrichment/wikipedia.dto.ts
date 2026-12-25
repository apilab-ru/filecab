import { IsOptional, IsString } from 'class-validator';

/** Validates the fields that Filecab reads from a REST page summary. */
export class WikipediaSummaryDto {
  @IsString() type!: string;
  @IsString() extract!: string;
  @IsOptional() @IsString() wikibase_item?: string;
}
