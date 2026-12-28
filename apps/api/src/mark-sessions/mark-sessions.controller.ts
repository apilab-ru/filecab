import {
  ApiErrorCode,
  Category,
  type IncompleteFranchiseList,
  type MarkSession,
} from '@filecab/contracts';
import { Body, Controller, Get, HttpCode, Inject, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCookieAuth,
  ApiHeader,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuthGuard, CurrentAccount } from '../auth/auth.guard';
import type { AuthIdentity } from '../auth/auth.service';
import { WebsiteSessionGuard } from '../auth/website-session.guard';
import { DATABASE_CLIENT } from '../database/database.token';
import type { PrismaClient } from '../generated/prisma/client';
import { ApiException } from '../http/api-error';
import { ApiErrorDto } from '../http/openapi.dto';
import { RequestDtoPipe } from '../http/validation';
import { LibraryInputGuard } from '../library/library.controller';
import { loadIncompleteFranchises } from './incomplete-franchises';
import { MarkSessionService } from './mark-session.service';
import {
  IncompleteFranchiseListDto,
  MarkSessionDto,
  MarkSessionRequestDto,
} from './mark-sessions.dto';

/**
 * Quick marking sessions and the incomplete franchises of the owner. Website sessions only: an
 * extension token gets 401.
 */
@ApiTags('Owner library')
@ApiHeader({
  name: 'X-Filecab-Owner',
  required: false,
  description:
    'Optional account precondition. Must match the authenticated owner; does not select an owner.',
})
@ApiBearerAuth()
@ApiCookieAuth()
@ApiResponse({ status: 400, type: ApiErrorDto, description: 'Invalid filters or query' })
@ApiResponse({
  status: 401,
  type: ApiErrorDto,
  description: 'Authentication required or not a website session',
})
@ApiResponse({ status: 409, type: ApiErrorDto, description: 'The account changed' })
@UseGuards(AuthGuard, WebsiteSessionGuard, LibraryInputGuard)
@Controller('library')
export class MarkSessionsController {
  constructor(
    @Inject(MarkSessionService) private readonly sessions: MarkSessionService,
    @Inject(DATABASE_CLIENT) private readonly database: PrismaClient,
  ) {}

  @Post('mark-sessions')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Start a quick marking session',
    description:
      'POST /api/v1/library/mark-sessions. Returns up to 40 items in the final order and advances the queue position of the filter combination.',
  })
  @ApiBody({ type: MarkSessionRequestDto })
  @ApiResponse({ status: 200, type: MarkSessionDto })
  start(
    @CurrentAccount() account: AuthIdentity,
    @Body(new RequestDtoPipe(MarkSessionRequestDto)) body: MarkSessionRequestDto,
  ): Promise<MarkSession> {
    if (body.category === Category.Anime && body.country !== null)
      throw new ApiException(400, ApiErrorCode.ValidationError, 'Anime has no country filter');

    return this.sessions.prepare(account.ownerId, {
      category: body.category,
      period: body.period,
      genre: body.genre,
      country: body.country,
    });
  }

  @Get('incomplete-franchises')
  @ApiOperation({
    summary: 'List the incomplete franchises',
    description:
      'GET /api/v1/library/incomplete-franchises. The handled anime franchises and film collections with a released member missing.',
  })
  @ApiResponse({ status: 200, type: IncompleteFranchiseListDto })
  async incomplete(@CurrentAccount() account: AuthIdentity): Promise<IncompleteFranchiseList> {
    return {
      schemaVersion: 1,
      franchises: await loadIncompleteFranchises(this.database, account.ownerId),
    };
  }
}
