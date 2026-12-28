import { Module } from '@nestjs/common';
import { MarkDecisionsController } from './mark-decisions.controller';

/** Private quick marking decisions. CoreModule provides the shared services. */
@Module({ controllers: [MarkDecisionsController] })
export class MarkDecisionsModule {}
