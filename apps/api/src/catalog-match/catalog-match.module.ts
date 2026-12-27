import { Module, type DynamicModule } from '@nestjs/common';
import { CATALOG_MATCH_OPTIONS, type CatalogMatchOptions } from './catalog-match-options';
import { CatalogMatchRunner } from './catalog-match-runner';
import { CatalogMatchController } from './catalog-match.controller';
import { CatalogMatchService } from './catalog-match.service';

/** Catalog data jobs of library entries. CoreModule provides the shared services. */
@Module({})
export class CatalogMatchModule {
  static register(options: CatalogMatchOptions): DynamicModule {
    return {
      module: CatalogMatchModule,
      controllers: [CatalogMatchController],
      providers: [
        { provide: CATALOG_MATCH_OPTIONS, useValue: options },
        CatalogMatchService,
        CatalogMatchRunner,
      ],
    };
  }
}
