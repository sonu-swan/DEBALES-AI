import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { ActionType } from '../rules/rule.schema';

export type JobExecutionDocument = JobExecution & Document;

export enum JobStatus {
  PENDING = 'pending',
  RUNNING = 'running',
  SUCCESS = 'success',
  FAILED = 'failed',
}

@Schema({ timestamps: true })
export class JobExecution {
  _id: Types.ObjectId;

  @Prop({ required: true, index: true })
  tenantId: Types.ObjectId;

  @Prop({ required: true, index: true })
  webhookEventId: Types.ObjectId;

  @Prop({ required: true })
  ruleId: Types.ObjectId;

  @Prop({ required: true, default: 0 })
  actionIndex: number;

  @Prop({ required: true })
  ruleName: string;

  @Prop({ required: true, enum: ActionType })
  actionType: ActionType;

  @Prop({ type: Object, default: {} })
  actionConfig: Record<string, any>;

  @Prop({ type: String, enum: JobStatus, default: JobStatus.PENDING, index: true })
  status: JobStatus;

  @Prop({ default: 0 })
  attempts: number;

  @Prop()
  lastError?: string;

  @Prop({ type: Object })
  result?: Record<string, any>;

  @Prop()
  startedAt?: Date;

  @Prop()
  finishedAt?: Date;


  @Prop()
  bullJobId?: string;
}

export const JobExecutionSchema = SchemaFactory.createForClass(JobExecution);
JobExecutionSchema.index({ tenantId: 1, status: 1, createdAt: -1 });
JobExecutionSchema.index({ webhookEventId: 1, ruleId: 1, actionIndex: 1 }, { unique: true });
