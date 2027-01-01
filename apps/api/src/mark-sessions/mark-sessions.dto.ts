import {
  Category,
  MarkSubjectKind,
  ReleaseState,
  type IncompleteFranchise,
  type IncompleteFranchiseList,
  type MarkPeriod,
  type MarkSession,
  type MarkSessionItem,
  type MarkSessionMember,
  type MarkSessionRequest,
} from '@filecab/contracts';
import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsString, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { MARK_PERIOD_PATTERN } from './mark-period';

/** Matches an ISO 3166-1 alpha-2 country code. */
const MARK_SESSION_COUNTRY_PATTERN = /^[A-Z]{2}$/;

/** Validates the filters of a new quick marking session. */
export class MarkSessionRequestDto implements MarkSessionRequest {
  @ApiProperty({ enum: Category })
  @IsEnum(Category)
  category!: Category;

  @ApiProperty({
    type: String,
    pattern: MARK_PERIOD_PATTERN.source,
    description: '`all`, `earlier`, a decade from `1970s` to `2020s`, or one year of such a decade',
  })
  @IsString()
  @Matches(MARK_PERIOD_PATTERN)
  period!: MarkPeriod;

  @ApiProperty({ type: String, nullable: true, maxLength: 100, description: 'Internal genre key' })
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  genre!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    pattern: MARK_SESSION_COUNTRY_PATTERN.source,
    description: 'ISO 3166-1 code of a production country. Null for anime.',
  })
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @Matches(MARK_SESSION_COUNTRY_PATTERN)
  country!: string | null;
}

/** Documents one member of an anime franchise. */
export class MarkSessionMemberDto implements MarkSessionMember {
  @ApiProperty({ type: String, format: 'uuid' }) catalogId!: string;
  @ApiProperty({ enum: ReleaseState, nullable: true }) releaseState!: ReleaseState | null;
  @ApiProperty({ type: Number, nullable: true }) year!: number | null;
  @ApiProperty({ type: Boolean }) eligible!: boolean;
}

/** Documents one item of a session. */
export class MarkSessionItemDto implements MarkSessionItem {
  @ApiProperty({ type: String, description: '`title:<catalogId>` or `franchise:<key>`' })
  key!: string;

  @ApiProperty({ enum: MarkSubjectKind }) subjectKind!: MarkSubjectKind;
  @ApiProperty({ type: String }) subjectId!: string;
  @ApiProperty({ type: String, format: 'uuid' }) catalogId!: string;
  @ApiProperty({ type: () => [MarkSessionMemberDto] }) members!: MarkSessionMember[];
  @ApiProperty({ enum: ReleaseState, nullable: true }) releaseState!: ReleaseState | null;
  @ApiProperty({ type: Number, nullable: true }) year!: number | null;
}

/** Documents the items of a new session in their final order. */
export class MarkSessionDto implements MarkSession {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: () => [MarkSessionItemDto] }) items!: MarkSessionItem[];
  @ApiProperty({ type: Boolean }) exhausted!: boolean;
}

/** Documents one incomplete franchise. */
export class IncompleteFranchiseDto implements IncompleteFranchise {
  @ApiProperty({ enum: [Category.Anime, Category.Films] }) category!: Category;
  @ApiProperty({ type: String }) franchise!: string;
  @ApiProperty({ type: [String], format: 'uuid' }) memberIds!: string[];
  @ApiProperty({ type: [String], format: 'uuid' }) entryIds!: string[];
}

/** Documents the incomplete franchises of the owner. */
export class IncompleteFranchiseListDto implements IncompleteFranchiseList {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: () => [IncompleteFranchiseDto] }) franchises!: IncompleteFranchise[];
}
