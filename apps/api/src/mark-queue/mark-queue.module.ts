import { Module, type DynamicModule } from '@nestjs/common';
import { MARK_QUEUE_OPTIONS, type MarkQueueOptions } from './mark-queue-options';

/** The quick marking base queues: the daily build and `items/batch`. */
@Module({})
export class MarkQueueModule {
  static register(options: MarkQueueOptions): DynamicModule {
    return {
      module: MarkQueueModule,
      providers: [{ provide: MARK_QUEUE_OPTIONS, useValue: options }],
    };
  }
}
