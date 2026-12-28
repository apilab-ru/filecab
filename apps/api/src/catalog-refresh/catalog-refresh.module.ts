import { Module, type DynamicModule } from '@nestjs/common';
import { CatalogRefreshAdminController } from './catalog-refresh-admin.controller';
import { CATALOG_REFRESH_OPTIONS, type CatalogRefreshOptions } from './catalog-refresh-options';
import { CatalogRefreshRunner } from './catalog-refresh-runner';

/** Catalog detail refresh jobs. CoreModule provides the shared services. */
@Module({})
export class CatalogRefreshModule {
  static register(options: CatalogRefreshOptions): DynamicModule {
    return {
      module: CatalogRefreshModule,
      controllers: [CatalogRefreshAdminController],
      providers: [{ provide: CATALOG_REFRESH_OPTIONS, useValue: options }, CatalogRefreshRunner],
    };
  }
}
