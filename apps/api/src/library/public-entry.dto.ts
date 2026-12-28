import { ApiProperty } from '@nestjs/swagger';
import { SnapshotDto } from './response.dto';

/** Documents one public entry without notes, links or identities. */
export class PublicEntryDto {
  @ApiProperty({ type: String, enum: ['anime', 'films', 'tv'] }) category!: string;
  @ApiProperty({ type: String }) userTitle!: string;
  @ApiProperty({ type: String, nullable: true }) status!: string | null;
  @ApiProperty({ type: 'integer' }) rating!: number;
  @ApiProperty({ type: 'integer', nullable: true, description: 'Null means unknown progress.' })
  progress!: number | null;
  @ApiProperty({ type: () => SnapshotDto }) snapshot!: SnapshotDto;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
}
