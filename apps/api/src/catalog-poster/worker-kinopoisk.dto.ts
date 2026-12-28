import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDefined,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/** The response of `GET /v1.5/token`. */
export class KinopoiskTokenDto {
  @IsInt() @Min(0) requestsLimit!: number;
  @IsInt() requestsRemaining!: number;
  @IsISO8601({ strict: true }) resetAt!: string;
}

/** The envelope of a poster lookup. Each document is validated on its own. */
export class KinopoiskPosterResponseDto {
  @IsArray() docs!: unknown[];
  @IsOptional() @IsBoolean() hasNext?: boolean | null;
  @IsOptional() @IsString() @MaxLength(4096) next?: string | null;
}

/** The external IDs of a lookup result. */
export class KinopoiskPosterIdsDto {
  @IsInt() @Min(1) tmdb!: number;
}

/** The poster of a lookup result. */
export class KinopoiskPosterImageDto {
  @IsOptional() @IsString() url?: string | null;
}

/** The vote counts of a lookup result. Only the Kinopoisk count is used. */
export class KinopoiskPosterVotesDto {
  @IsInt() @Min(0) @Max(2_147_483_647) kp!: number;
}

/** One result of a poster lookup. */
export class KinopoiskPosterDto {
  @IsString() type!: string;
  @IsOptional() @IsBoolean() isSeries?: boolean | null;
  /** Validated on its own, so that bad counts keep the poster of the result. */
  @IsOptional() votes?: unknown;

  @IsDefined()
  @ValidateNested()
  @Type(() => KinopoiskPosterIdsDto)
  externalId!: KinopoiskPosterIdsDto;

  /** Optional, so that a result without a poster still gives its vote count. */
  @IsOptional()
  @ValidateNested()
  @Type(() => KinopoiskPosterImageDto)
  poster?: KinopoiskPosterImageDto | null;
}
