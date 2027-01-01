import {
  ApiErrorCode,
  QUICK_MARKING_ADMIN_FEATURE,
  QuickMarkingJobKind,
  type QuickMarkingJobRequest,
  type QuickMarkingJobStatus,
} from '@filecab/contracts';
import { Body, Controller, Get, HttpCode, Inject, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiProperty,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { CatalogOperatorGuard } from '../catalog/catalog-operator';
import { QuickMarkingJobDto } from '../catalog-jobs/catalog-jobs.dto';
import { ApiException } from '../http/api-error';
import { ApiErrorDto } from '../http/openapi.dto';
import { RequestDtoPipe } from '../http/validation';
import { QuickMarkingJobDispatcher } from './quick-marking-job-dispatcher';
import { QUICK_MARKING_JOB_RUNNERS, type QuickMarkingJobRunner } from './quick-marking-job-runner';
import { QuickMarkingJobStore } from './quick-marking-job-store';

/** Names a quick marking job. */
export class QuickMarkingJobRequestDto implements QuickMarkingJobRequest {
  @ApiProperty({ enum: QuickMarkingJobKind, enumName: 'QuickMarkingJobKind' })
  @IsEnum(QuickMarkingJobKind)
  job!: QuickMarkingJobKind;
}

/** Documents the latest job of one `job` value. */
export class QuickMarkingJobStatusDto implements QuickMarkingJobStatus {
  @ApiProperty({ type: Number, enum: [1] }) schemaVersion!: 1;
  @ApiProperty({ type: () => QuickMarkingJobDto, nullable: true })
  job!: QuickMarkingJobDto | null;
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'The next scheduled start',
  })
  nextRunAt!: string | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Kinopoisk requests of the vote pass in the current Kinopoisk day',
  })
  requestsToday!: number | null;
}

/** Lets catalog operators start, stop and read the quick marking jobs. */
@ApiTags('Catalog administration')
@ApiBearerAuth()
@UseGuards(CatalogOperatorGuard)
@ApiResponse({ status: 400, type: ApiErrorDto, description: 'Unknown job' })
@ApiResponse({ status: 403, type: ApiErrorDto, description: 'Catalog operator access required' })
@Controller(`catalog/admin/${QUICK_MARKING_ADMIN_FEATURE}`)
export class QuickMarkingAdminController {
  constructor(
    @Inject(QuickMarkingJobStore) private readonly store: QuickMarkingJobStore,
    @Inject(QuickMarkingJobDispatcher) private readonly dispatcher: QuickMarkingJobDispatcher,
    @Inject(QUICK_MARKING_JOB_RUNNERS) private readonly runners: QuickMarkingJobRunner[],
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Read the latest quick marking job (operator only; no sign-in in development)',
  })
  @ApiQuery({ name: 'job', enum: QuickMarkingJobKind, required: true })
  @ApiResponse({ status: 200, type: QuickMarkingJobStatusDto })
  status(
    @Query(new RequestDtoPipe(QuickMarkingJobRequestDto)) query: QuickMarkingJobRequestDto,
  ): Promise<QuickMarkingJobStatus> {
    return this.read(query.job);
  }

  @Post()
  @HttpCode(202)
  @ApiOperation({
    summary: 'Start a quick marking job (operator only; no sign-in in development)',
    description: 'When the job is queued or running, the route returns it.',
  })
  @ApiBody({ type: QuickMarkingJobRequestDto })
  @ApiResponse({ status: 202, type: QuickMarkingJobStatusDto })
  @ApiResponse({ status: 409, type: ApiErrorDto, description: 'The job cannot start now' })
  async start(
    @Body(new RequestDtoPipe(QuickMarkingJobRequestDto)) body: QuickMarkingJobRequestDto,
  ): Promise<QuickMarkingJobStatus> {
    const latest = await this.store.latest(body.job);

    if (latest?.state !== 'queued' && latest?.state !== 'running') {
      const refusal = await this.runner(body.job)?.canStart?.();

      if (refusal) throw new ApiException(409, ApiErrorCode.Conflict, refusal);

      await this.store.create(body.job);
      this.dispatcher.wake();
    }

    return this.read(body.job);
  }

  @Post('stop')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Stop the active quick marking job (operator only; no sign-in in development)',
    description:
      'Sets the queued or running job to cancelled and keeps its counts. Without an active job, the route changes nothing and returns the latest job.',
  })
  @ApiBody({ type: QuickMarkingJobRequestDto })
  @ApiResponse({ status: 200, type: QuickMarkingJobStatusDto })
  async stop(
    @Body(new RequestDtoPipe(QuickMarkingJobRequestDto)) body: QuickMarkingJobRequestDto,
  ): Promise<QuickMarkingJobStatus> {
    if (await this.store.requestStop(body.job)) this.dispatcher.abort(body.job);

    return this.read(body.job);
  }

  /** Returns the runner of a `job` value, if one is registered. */
  private runner(job: QuickMarkingJobKind): QuickMarkingJobRunner | undefined {
    return this.runners.find((item) => item.job === job);
  }

  /** Builds the status of a `job` value. */
  private async read(job: QuickMarkingJobKind): Promise<QuickMarkingJobStatus> {
    const runner = this.runner(job);

    return {
      schemaVersion: 1,
      job: await this.store.latest(job),
      nextRunAt: runner?.nextRunAt?.()?.toISOString() ?? null,
      requestsToday: (await runner?.requestsToday?.()) ?? null,
    };
  }
}
