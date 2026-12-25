import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDefined,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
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
}

/** The external IDs of a lookup result. */
export class KinopoiskPosterIdsDto {
  @IsInt() @Min(1) tmdb!: number;
}

/** The poster of a lookup result. */
export class KinopoiskPosterImageDto {
  @IsOptional() @IsString() url?: string | null;
}

/** One result of a poster lookup. */
export class KinopoiskPosterDto {
  @IsString() type!: string;
  @IsOptional() @IsBoolean() isSeries?: boolean | null;

  @IsDefined()
  @ValidateNested()
  @Type(() => KinopoiskPosterIdsDto)
  externalId!: KinopoiskPosterIdsDto;

  @IsDefined()
  @ValidateNested()
  @Type(() => KinopoiskPosterImageDto)
  poster!: KinopoiskPosterImageDto;
}
