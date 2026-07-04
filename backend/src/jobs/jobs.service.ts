import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectQueue } from '@nestjs/bullmq';
import { Model, Types } from 'mongoose';
import { Queue } from 'bullmq';
import { JobExecution, JobExecutionDocument, JobStatus } from './job-execution.schema';
import { ACTION_DISPATCH_QUEUE } from '../queue/queue.constants';

@Injectable()
export class JobsService {
  constructor(
    @InjectModel(JobExecution.name) private jobExecModel: Model<JobExecutionDocument>,
    @InjectQueue(ACTION_DISPATCH_QUEUE) private actionQueue: Queue,
  ) {}

  async listForTenant(tenantId: Types.ObjectId, status?: string) {
    const filter: Record<string, any> = { tenantId };
    if (status) filter.status = status;
    return this.jobExecModel.find(filter).sort({ createdAt: -1 }).limit(200).lean();
  }

  async findOneForTenant(tenantId: Types.ObjectId, id: string) {
    const job = await this.jobExecModel.findOne({ _id: id, tenantId }).lean();
    if (!job) throw new NotFoundException('Job not found');
    return job;
  }

  async replay(tenantId: Types.ObjectId, id: string) {
    const job = await this.jobExecModel.findOne({ _id: id, tenantId });
    if (!job) throw new NotFoundException('Job not found');
    if (job.status === JobStatus.RUNNING) {
      throw new BadRequestException('Job is currently running, cannot replay yet');
    }

    await this.jobExecModel.updateOne(
      { _id: job._id },
      { $set: { status: JobStatus.PENDING }, $unset: { lastError: 1, result: 1 } },
    );

    await this.actionQueue.add(
      'dispatch-action',
      { jobExecutionId: job._id.toString() },
      { jobId: `${job._id.toString()}:replay:${Date.now()}`, attempts: 3, backoff: { type: 'exponential', delay: 2000 } },
    );

    return { replayed: true, jobId: job._id.toString() };
  }
}
