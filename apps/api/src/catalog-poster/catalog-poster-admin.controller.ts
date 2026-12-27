import type { CatalogPosterAdminStatus } from '@filecab/contracts';
import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CatalogOperatorGuard } from '../catalog/catalog-operator';
import { ApiErrorDto } from '../http/openapi.dto';
import { CatalogPosterAdminStatusDto } from './catalog-poster-admin.dto';
import { CatalogPosterAdminService } from './catalog-poster-admin.service';

/** Lets catalog operators read the state of the poster worker and the poster store. */
@ApiTags('Catalog administration')
@ApiBearerAuth()
@UseGuards(CatalogOperatorGuard)
@ApiResponse({ status: 403, type: ApiErrorDto, description: 'Catalog operator access required' })
@Controller('catalog/admin')
export class CatalogPosterAdminController {
  constructor(
    @Inject(CatalogPosterAdminService) private readonly posters: CatalogPosterAdminService,
  ) {}

  @Get('posters')
  @ApiOperation({
    summary: 'Read the poster worker and store state (operator only; no sign-in in development)',
    description: 'Sends no provider requests.',
  })
  @ApiResponse({ status: 200, type: CatalogPosterAdminStatusDto })
  status(): Promise<CatalogPosterAdminStatus> {
    return this.posters.status();
  }
}
