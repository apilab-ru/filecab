import { Module, type DynamicModule } from '@nestjs/common';
import { AUTH_ENVIRONMENT } from '../auth/credentials';
import type { ApiEnvironment } from '../config/environment';
import { DATABASE_CLIENT } from '../database/database.token';
import type { PrismaClient } from '../generated/prisma/client';
import { CredentialCipher } from './credential-cipher';
import type { ListSyncAdapter } from './list-sync-adapter';
import {
  LIST_SYNC_ADAPTERS,
  LIST_SYNC_CREDENTIAL_CIPHER,
  LIST_SYNC_OPTIONS,
  type ListSyncOptions,
} from './list-sync-options';
import { ListSyncRunner } from './list-sync-runner';
import { ListSyncController } from './list-sync.controller';
import { ListSyncService } from './list-sync.service';
import { shikimoriListAdapters } from './shikimori-list.registration';

/** External list connections and jobs. CoreModule provides the shared services. */
@Module({})
export class ListSyncModule {
  static register(options: ListSyncOptions): DynamicModule {
    return {
      module: ListSyncModule,
      controllers: [ListSyncController],
      providers: [
        { provide: LIST_SYNC_OPTIONS, useValue: options },
        {
          provide: LIST_SYNC_ADAPTERS,
          inject: [AUTH_ENVIRONMENT, DATABASE_CLIENT],
          useFactory: (environment: ApiEnvironment, database: PrismaClient): ListSyncAdapter[] =>
            options.adapters ?? shikimoriListAdapters(environment, database),
        },
        {
          provide: LIST_SYNC_CREDENTIAL_CIPHER,
          inject: [AUTH_ENVIRONMENT],
          useFactory: (environment: ApiEnvironment): CredentialCipher | null =>
            environment.encryptionKey ? new CredentialCipher(environment.encryptionKey) : null,
        },
        ListSyncService,
        ListSyncRunner,
      ],
    };
  }
}
