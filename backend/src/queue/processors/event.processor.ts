import { Processor, WorkerHost, InjectQueue } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Job, Queue } from 'bullmq';
import {
  WebhookEvent,
  WebhookEventDocument,
  WebhookEventStatus,
} from '../../webhooks/webhook-event.schema';
import { AutomationRule, RuleDocument } from '../../rules/rule.schema';
import { JobExecution, JobExecutionDocument, JobStatus } from '../../jobs/job-execution.schema';
import { RuleEngineService } from '../../rules/rule-engine.service';
import { ACTION_DISPATCH_QUEUE, EVENT_PROCESSING_QUEUE } from '../queue.constants';

interface EventProcessingJobData {
  eventId: string;
}

@Processor(EVENT_PROCESSING_QUEUE, { concurrency: 5 })
export class EventProcessor extends WorkerHost {
  private readonly logger = new Logger(EventProcessor.name);

  constructor(
    @InjectModel(WebhookEvent.name) private eventModel: Model<WebhookEventDocument>,
    @InjectModel(AutomationRule.name) private ruleModel: Model<RuleDocument>,
    @InjectModel(JobExecution.name) private jobExecModel: Model<JobExecutionDocument>,
    private ruleEngine: RuleEngineService,
    @InjectQueue(ACTION_DISPATCH_QUEUE) private actionQueue: Queue,
  ) {
    super();
  }

  async process(job: Job<EventProcessingJobData>): Promise<void> {
    const { eventId } = job.data;
    const event = await this.eventModel.findOneAndUpdate(
      { _id: eventId, status: { $ne: WebhookEventStatus.PROCESSED } },
      { $set: { status: WebhookEventStatus.QUEUED } },
      { new: false },
    );

    if (!event) {
      this.logger.log(`Event ${eventId} already processed, skipping duplicate job`);
      return;
    }

    try {
      const rules = await this.ruleModel.find({
        tenantId: event.tenantId,
        source: event.source,
        eventType: event.eventType,
        enabled: true,
      });

      const matched = rules.filter((rule) => this.ruleEngine.matches(rule.conditions, event.payload));

      let dispatchedCount = 0;
      for (const rule of matched) {
        for (let actionIndex = 0; actionIndex < rule.actions.length; actionIndex++) {
          const action = rule.actions[actionIndex];

    
          const jobExec = await this.jobExecModel.findOneAndUpdate(
            { webhookEventId: event._id, ruleId: rule._id, actionIndex },
            {
              $setOnInsert: {
                tenantId: event.tenantId,
                webhookEventId: event._id,
                ruleId: rule._id,
                ruleName: rule.name,
                actionType: action.type,
                actionConfig: action.config,
                status: JobStatus.PENDING,
              },
            },
            { upsert: true, new: true },
          );

          if (jobExec.status !== JobStatus.SUCCESS) {
            await this.actionQueue.add(
              'dispatch-action',
              { jobExecutionId: jobExec._id.toString() },
              { jobId: jobExec._id.toString(), attempts: 3, backoff: { type: 'exponential', delay: 2000 } },
            );
            dispatchedCount++;
          }
        }
      }

      await this.eventModel.updateOne(
        { _id: event._id },
        { $set: { status: WebhookEventStatus.PROCESSED, matchedRuleCount: matched.length }, $unset: { error: 1 } },
      );

      this.logger.log(
        `Event ${eventId}: ${matched.length} rule(s) matched, ${dispatchedCount} action(s) (re)dispatched`,
      );
    } catch (err: any) {
      await this.eventModel.updateOne(
        { _id: event._id },
        { $set: { status: WebhookEventStatus.FAILED, error: err.message } },
      );
      // Rethrow so BullMQ marks this job attempt failed and applies retry/backoff.
      throw err;
    }
  }

}
