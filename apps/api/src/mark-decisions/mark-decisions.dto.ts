import {
  MARK_DECISION_MAX_WRITE,
  MarkDecisionKind,
  MarkDecisionRejection,
  MarkSubjectKind,
  type MarkDecision,
  type MarkDecisionList,
  type MarkDecisionRejected,
  type MarkDecisionWrite,
  type MarkDecisionWriteRequest,
  type MarkDecisionWriteResponse,
} from '@filecab/contracts';
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsISO8601,
  IsString,
  isUUID,
  Matches,
  ValidateBy,
  ValidateIf,
  ValidateNested,
  type ValidationArguments,
} from 'class-validator';

/** A franchise key with its provider prefix. The database check of `MarkDecision` is the same. */
export const MARK_DECISION_FRANCHISE_KEY_PATTERN = /^(shikimori|tmdb-collection):.{1,200}$/u;

/** A full ISO date and time with a zone. The contract keeps the device time; the server ignores it. */
export const MARK_DECISION_TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;

/** Tells whether a subject ID has the format of its subject kind. */
function validSubjectId(value: unknown, args?: ValidationArguments): boolean {
  if (typeof value !== 'string') return false;

  const kind = (args?.object as Partial<MarkDecisionWrite> | undefined)?.subjectKind;

  if (kind === MarkSubjectKind.Title) return isUUID(value, 'all');

  return kind === MarkSubjectKind.Franchise && MARK_DECISION_FRANCHISE_KEY_PATTERN.test(value);
}

/** Validates one decision write. A null decision clears the key. */
export class MarkDecisionWriteDto implements MarkDecisionWrite {
  @ApiProperty({ enum: MarkSubjectKind })
  @IsEnum(MarkSubjectKind)
  subjectKind!: MarkSubjectKind;

  @ApiProperty({
    type: String,
    description: 'A catalog UUID for a title, or a franchise key such as `shikimori:naruto`.',
  })
  @IsString()
  @ValidateBy({ name: 'markSubjectId', validator: { validate: validSubjectId } })
  subjectId!: string;

  @ApiProperty({ enum: MarkDecisionKind, nullable: true, description: 'Null clears the decision.' })
  @ValidateIf((_, value) => value !== null)
  @IsEnum(MarkDecisionKind)
  decision!: MarkDecisionKind | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Modification time from the device. The server ignores it and sets its own time.',
  })
  @IsISO8601({ strict: true })
  @Matches(MARK_DECISION_TIME_PATTERN)
  updatedAt!: string;
}

/** Validates a decision write of up to 500 keys. */
export class MarkDecisionWriteRequestDto implements MarkDecisionWriteRequest {
  @ApiProperty({ type: () => [MarkDecisionWriteDto], maxItems: MARK_DECISION_MAX_WRITE })
  @IsArray()
  @ArrayMaxSize(MARK_DECISION_MAX_WRITE)
  @ValidateNested({ each: true })
  @Type(() => MarkDecisionWriteDto)
  decisions!: MarkDecisionWriteDto[];
}

/** Documents one current private decision. */
export class MarkDecisionDto implements MarkDecision {
  @ApiProperty({ enum: MarkSubjectKind }) subjectKind!: MarkSubjectKind;
  @ApiProperty({ type: String }) subjectId!: string;
  @ApiProperty({ enum: MarkDecisionKind }) decision!: MarkDecisionKind;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
}

/** Documents the list of current private decisions. */
export class MarkDecisionListDto implements MarkDecisionList {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: () => [MarkDecisionDto] }) decisions!: MarkDecision[];
}

/** Documents one decision write that the server did not apply. */
export class MarkDecisionRejectedDto implements MarkDecisionRejected {
  @ApiProperty({ enum: MarkSubjectKind }) subjectKind!: MarkSubjectKind;
  @ApiProperty({ type: String }) subjectId!: string;
  @ApiProperty({ enum: MarkDecisionRejection }) reason!: MarkDecisionRejection;
}

/** Documents the result of each key of a decision write. */
export class MarkDecisionWriteResponseDto implements MarkDecisionWriteResponse {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: () => [MarkDecisionWriteDto] }) accepted!: MarkDecisionWrite[];
  @ApiProperty({ type: () => [MarkDecisionRejectedDto] }) rejected!: MarkDecisionRejected[];
}
