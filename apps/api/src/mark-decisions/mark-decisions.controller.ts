import type { MarkDecisionList, MarkDecisionWriteResponse } from '@filecab/contracts';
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
import { ApiErrorDto } from '../http/openapi.dto';
import { RequestDtoPipe } from '../http/validation';
import { LibraryInputGuard } from '../library/library.controller';
import { LibraryMutationService } from '../library/mutation.service';
import {
  applyMarkDecisionWrites,
  listMarkDecisions,
  normalizeMarkDecisionWrites,
} from './mark-decision-store';
import {
  MarkDecisionListDto,
  MarkDecisionWriteRequestDto,
  MarkDecisionWriteResponseDto,
} from './mark-decisions.dto';

/**
 * The private quick marking decisions of the signed-in owner. Feature owner data: it is not in the
 * public library, the replication change feed, the backup or the extension.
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
@ApiResponse({ status: 400, type: ApiErrorDto, description: 'Invalid or duplicate keys' })
@ApiResponse({ status: 401, type: ApiErrorDto, description: 'Website session required' })
@ApiResponse({
  status: 409,
  type: ApiErrorDto,
  description: 'Owner precondition failed or MARK_DECISION_LIMIT reached',
})
@UseGuards(AuthGuard, WebsiteSessionGuard, LibraryInputGuard)
@Controller('library/mark-decisions')
export class MarkDecisionsController {
  constructor(
    @Inject(DATABASE_CLIENT) private readonly database: PrismaClient,
    @Inject(LibraryMutationService) private readonly mutations: LibraryMutationService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'List the current private decisions, newest first',
    description: 'GET /api/v1/library/mark-decisions. Cleared decisions are not in the list.',
  })
  @ApiResponse({ status: 200, type: MarkDecisionListDto })
  async list(@CurrentAccount() account: AuthIdentity): Promise<MarkDecisionList> {
    return { schemaVersion: 1, decisions: await listMarkDecisions(this.database, account.ownerId) };
  }

  @Post()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Set or clear up to 500 private decisions',
    description:
      'POST /api/v1/library/mark-decisions. The last accepted write wins and gets the server time; the device time is ignored. A write of the stored value changes nothing. A decision of a title or franchise with an active library entry is rejected. A write over 20,000 decisions fails with MARK_DECISION_LIMIT and changes nothing.',
  })
  @ApiBody({ type: MarkDecisionWriteRequestDto })
  @ApiResponse({ status: 200, type: MarkDecisionWriteResponseDto })
  write(
    @CurrentAccount() account: AuthIdentity,
    @Body(new RequestDtoPipe(MarkDecisionWriteRequestDto)) body: MarkDecisionWriteRequestDto,
  ): Promise<MarkDecisionWriteResponse> {
    const writes = normalizeMarkDecisionWrites(body.decisions);

    return this.mutations.ownerTransaction(account.ownerId, (tx) =>
      applyMarkDecisionWrites(tx, account.ownerId, writes),
    );
  }
}
