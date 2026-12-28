import { Module, type DynamicModule } from '@nestjs/common';
import {
  CATALOG_SHIKIMORI_OPTIONS,
  type CatalogShikimoriOptions,
} from './catalog-shikimori-options';

/** The quick marking Shikimori catalog job. CoreModule provides the shared services. */
@Module({})
export class CatalogShikimoriModule {
  static register(options: CatalogShikimoriOptions): DynamicModule {
    return {
      module: CatalogShikimoriModule,
      providers: [{ provide: CATALOG_SHIKIMORI_OPTIONS, useValue: options }],
    };
  }
}
