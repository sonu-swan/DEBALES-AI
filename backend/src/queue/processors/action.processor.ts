import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Job } from 'bullmq';
import { JobExecution, JobExecutionDocument, JobStatus } from '../../jobs/job-execution.schema';
import { WebhookEvent, WebhookEventDocument } from '../../webhooks/webhook-event.schema';
import { ActionDispatcherService } from '../../actions/action-dispatcher.service';
import { ACTION_DISPATCH_QUEUE } from '../queue.constants';

interface ActionDispatchJobData {
  jobExecutionId: string;
}

@Processor(ACTION_DISPATCH_QUEUE, { concurrency: 10 })
export class ActionProcessor extends WorkerHost {
  private readonly logger = new Logger(ActionProcessor.name);

  constructor(
    @InjectModel(JobExecution.name) private jobExecModel: Model<JobExecutionDocument>,
    @InjectModel(WebhookEvent.name) private eventModel: Model<WebhookEventDocument>,
    private dispatcher: ActionDispatcherService,
  ) {
    super();
  }

  async process(job: Job<ActionDispatchJobData>): Promise<void> {
    const { jobExecutionId } = job.data;

  
    const claimed = await this.jobExecModel.findOneAndUpdate(
      { _id: jobExecutionId, status: { $in: [JobStatus.PENDING, JobStatus.FAILED] } },
      { $set: { status: JobStatus.RUNNING, startedAt: new Date() }, $inc: { attempts: 1 } },
      { new: true },
    );

    if (!claimed) {
      this.logger.log(`JobExecution ${jobExecutionId} already running/succeeded, skipping`);
      return;
    }

    try {
      const event = await this.eventModel.findById(claimed.webhookEventId).lean();
      if (!event) throw new Error('Source webhook event no longer exists');

      const result = await this.dispatcher.execute(
        claimed.tenantId.toString(),
        claimed.actionType,
        claimed.actionConfig,
        event.payload,
      );

      await this.jobExecModel.updateOne(
        { _id: claimed._id },
        { $set: { status: JobStatus.SUCCESS, result, finishedAt: new Date(), bullJobId: job.id }, $unset: { lastError: 1 } },
      );
      this.logger.log(`JobExecution ${jobExecutionId} succeeded (${claimed.actionType})`);
    } catch (err: any) {
      await this.jobExecModel.updateOne(
        { _id: claimed._id },
        { $set: { status: JobStatus.FAILED, lastError: err.message, finishedAt: new Date(), bullJobId: job.id } },
      );
      this.logger.warn(`JobExecution ${jobExecutionId} failed: ${err.message}`);
      throw err;
    }
  }
}
