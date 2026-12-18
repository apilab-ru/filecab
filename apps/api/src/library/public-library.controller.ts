import {
  ApiErrorCode,
  type PublicLibrary,
  type PublicLibraryCount,
  type PublicLibraryList,
  type PublicLibraryPage,
} from '@filecab/contracts';
import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiProperty, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Prisma } from '../generated/prisma/client';
import { AuthService } from '../auth/auth.service';
import { ApiException } from '../http/api-error';
import { ApiErrorDto } from '../http/openapi.dto';
import { RequestDtoPipe } from '../http/validation';
import { PublicLibraryListDto, PublicLibraryListQueryDto } from './public-library-list.dto';
import { readPublicLibraries } from './public-library-list';
import { PublicEntryDto } from './public-entry.dto';
import { readEntries } from './entry-storage';
import { publicEntries, STORED_USERNAME } from './public-library';
import {
  PublicLibraryCountDto,
  PublicLibraryCountQueryDto,
  PublicLibraryPageDto,
  PublicLibraryPageQueryDto,
} from './public-library-page.dto';
import { countPublicLibrary, readPublicLibraryPage } from './public-library-page';

/** Documents the 404 of a username without a public library. */
const NOT_FOUND = {
  status: 404,
  type: ApiErrorDto,
  description: 'Unknown, empty or invalid username. The response does not tell which.',
};

/** Documents the public projection of an account library. */
class PublicLibraryDto {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: String }) username!: string;
  @ApiProperty({ type: [PublicEntryDto] }) entries!: PublicEntryDto[];
}

@ApiTags('Public library')
@ApiResponse({ status: 429, type: ApiErrorDto, description: 'Too many requests from one client' })
@Controller('public/libraries')
export class PublicLibraryController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Get()
  @ApiOperation({
    summary: 'List the public libraries',
    description:
      'Anonymous. Lists the accounts that have a username and one or more shared titles. Hidden and deleted entries do not change the summary.',
  })
  @ApiResponse({ status: 200, type: PublicLibraryListDto })
  @ApiResponse({ status: 400, type: ApiErrorDto, description: 'Invalid query parameter' })
  libraries(
    @Query(new RequestDtoPipe(PublicLibraryListQueryDto)) query: PublicLibraryListQueryDto,
  ): Promise<PublicLibraryList> {
    return readPublicLibraries(this.auth.database, query);
  }

  @Get(':username/entries')
  @ApiOperation({
    summary: 'Read one page of a public library',
    description:
      'Anonymous. Searches, filters, sorts and paginates the shared titles of one category. Hidden and deleted entries, notes, links and identities are excluded before search, totals, counts and genres.',
  })
  @ApiParam({ name: 'username', example: 'anna' })
  @ApiResponse({ status: 200, type: PublicLibraryPageDto })
  @ApiResponse({ status: 400, type: ApiErrorDto, description: 'Invalid query parameter' })
  @ApiResponse(NOT_FOUND)
  async page(
    @Param('username') input: string,
    @Query(new RequestDtoPipe(PublicLibraryPageQueryDto)) query: PublicLibraryPageQueryDto,
  ): Promise<PublicLibraryPage> {
    return this.auth.database.$transaction(
      async (transaction) => {
        const { id, username } = await this.owner(input, transaction);

        return readPublicLibraryPage(transaction, id, username, query);
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  @Get(':username/entries/count')
  @ApiOperation({
    summary: 'Count the matches of a public library search and filters',
    description:
      'Anonymous. Applies the visibility, search and filter rules of the page route without sorting or pagination.',
  })
  @ApiParam({ name: 'username', example: 'anna' })
  @ApiResponse({ status: 200, type: PublicLibraryCountDto })
  @ApiResponse({ status: 400, type: ApiErrorDto, description: 'Invalid query parameter' })
  @ApiResponse(NOT_FOUND)
  async count(
    @Param('username') input: string,
    @Query(new RequestDtoPipe(PublicLibraryCountQueryDto)) query: PublicLibraryCountQueryDto,
  ): Promise<PublicLibraryCount> {
    return this.auth.database.$transaction(
      async (transaction) => {
        const { id } = await this.owner(input, transaction);

        return countPublicLibrary(transaction, id, query);
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  @Get(':username')
  @ApiOperation({
    summary: 'Read the public read-only library of a username',
    description:
      'Anonymous. Hidden and deleted entries, notes, links, entry UUIDs, catalog IDs and versions are excluded.',
  })
  @ApiParam({ name: 'username', example: 'anna' })
  @ApiResponse({ status: 200, type: PublicLibraryDto })
  @ApiResponse(NOT_FOUND)
  async library(@Param('username') input: string): Promise<PublicLibrary> {
    const { id, username } = await this.owner(input);
    const rows = await this.auth.database.libraryEntry.findMany({
      where: { ownerId: id, deleted: false },
      orderBy: { id: 'asc' },
      select: { document: true },
    });

    return {
      schemaVersion: 1,
      username,
      entries: publicEntries(
        await readEntries(
          this.auth.database,
          rows.map((row) => row.document),
        ),
      ),
    };
  }

  /** Finds the owner of a username. A username that cannot exist gives the same 404. */
  private async owner(
    input: string,
    database: Pick<Prisma.TransactionClient, 'user'> = this.auth.database,
  ): Promise<{ id: string; username: string }> {
    const username = input.toLowerCase();
    const user = STORED_USERNAME.test(username)
      ? await database.user.findUnique({ where: { username }, select: { id: true } })
      : null;

    if (!user) throw new ApiException(404, ApiErrorCode.NotFound, 'Library not found');

    return { id: user.id, username };
  }
}
