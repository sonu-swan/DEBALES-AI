import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { MongooseModule } from '@nestjs/mongoose';
import { EVENT_PROCESSING_QUEUE, ACTION_DISPATCH_QUEUE } from './queue.constants';
import { EventProcessor } from './processors/event.processor';
import { ActionProcessor } from './processors/action.processor';
import { WebhookEvent, WebhookEventSchema } from '../webhooks/webhook-event.schema';
import { AutomationRule, RuleSchema } from '../rules/rule.schema';
import { JobExecution, JobExecutionSchema } from '../jobs/job-execution.schema';
import { RuleEngineService } from '../rules/rule-engine.service';
import { ActionsModule } from '../actions/actions.module';

@Module({
  imports: [
    BullModule.registerQueue(
      {
        name: EVENT_PROCESSING_QUEUE,
        defaultJobOptions: {
          attempts: 5,
          backoff: { type: 'exponential', delay: 3000 },
          removeOnComplete: { count: 500 },
          removeOnFail: false, // keep failed jobs visible for debugging
        },
      },
      {
        name: ACTION_DISPATCH_QUEUE,
        defaultJobOptions: {
          removeOnComplete: { count: 500 },
          removeOnFail: false,
        },
      },
    ),
    MongooseModule.forFeature([
      { name: WebhookEvent.name, schema: WebhookEventSchema },
      { name: AutomationRule.name, schema: RuleSchema },
      { name: JobExecution.name, schema: JobExecutionSchema },
    ]),
    ActionsModule,
  ],
  providers: [EventProcessor, ActionProcessor, RuleEngineService],
  exports: [BullModule],
})
export class QueueModule {}
