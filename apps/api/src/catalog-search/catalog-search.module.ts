import { Module } from '@nestjs/common';
import { LocalCatalogSearchService } from './local-catalog-search.service';

/** Local catalog search. CoreModule provides the shared services. */
@Module({
  providers: [LocalCatalogSearchService],
  exports: [LocalCatalogSearchService],
})
export class CatalogSearchModule {}
