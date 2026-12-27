import { ApiErrorCode } from '@filecab/contracts';
import { Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import { CatalogOperatorGuard } from '../catalog/catalog-operator';
import { ApiException } from '../http/api-error';
import { ApiErrorDto } from '../http/openapi.dto';

/** Lets operators check that a deployed API reports its failures to Sentry. */
@ApiTags('Diagnostics administration')
@ApiBearerAuth()
@ApiCookieAuth()
@UseGuards(CatalogOperatorGuard)
@Controller('diagnostics/admin/error-report')
export class ErrorReportAdminController {
  @Post()
  @ApiOperation({
    summary: 'Fail on purpose to test error reporting (operator only; no sign-in in development)',
    description:
      'Always returns HTTP 500. In production with a Sentry DSN, the API also sends one event. Its correlation_id tag is equal to the correlationId of the response.',
  })
  @ApiResponse({ status: 401, type: ApiErrorDto, description: 'Authentication required' })
  @ApiResponse({ status: 403, type: ApiErrorDto, description: 'Operator access required' })
  @ApiResponse({ status: 500, type: ApiErrorDto, description: 'The intentional test failure' })
  fail(): never {
    const failure = new ApiException(500, ApiErrorCode.InternalError, 'Error reporting test');
    // Sentry drops an event that is equal to the previous one. The sanitizer and the response use
    // only the safe message, so this value stays in the process.
    failure.message = `Error reporting test ${randomUUID()}`;

    throw failure;
  }
}
