import { Module } from '@nestjs/common';
import { DATABASE_CLIENT } from '../database/database.token';
import type { PrismaClient } from '../generated/prisma/client';
import { MarkSessionService } from './mark-session.service';
import { MarkSessionsController } from './mark-sessions.controller';

/** Quick marking sessions and the incomplete franchises. CoreModule provides the shared services. */
@Module({
  controllers: [MarkSessionsController],
  providers: [
    {
      provide: MarkSessionService,
      inject: [DATABASE_CLIENT],
      useFactory: (database: PrismaClient) => new MarkSessionService(database),
    },
  ],
})
export class MarkSessionsModule {}
