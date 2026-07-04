import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type WebhookEventDocument = WebhookEvent & Document;

export enum WebhookEventStatus {
  RECEIVED = 'received', // persisted, not yet picked up by a worker
  QUEUED = 'queued', // handed to BullMQ
  PROCESSED = 'processed', // rule evaluation finished (regardless of action outcomes)
  FAILED = 'failed', // evaluation itself blew up (rare; actions failing is tracked separately)
}

@Schema({ timestamps: true })
export class WebhookEvent {
  _id: Types.ObjectId;

  @Prop({ required: true, index: true })
  tenantId: Types.ObjectId;

  @Prop({ required: true })
  source: string; // e.g. 'shopify', 'stripe', 'custom-crm'

  @Prop({ required: true })
  eventType: string; // e.g. 'order.created'

  // Deduplication key: the provider's own event id when available, else a hash
  // of the raw body. Combined with tenantId+source this must be globally unique.
  @Prop({ required: true })
  dedupeKey: string;

  @Prop({ type: Object, required: true })
  payload: Record<string, any>;

  @Prop({ type: String, enum: WebhookEventStatus, default: WebhookEventStatus.RECEIVED })
  status: WebhookEventStatus;

  @Prop()
  error?: string;

  @Prop({ default: 0 })
  matchedRuleCount: number;
}

export const WebhookEventSchema = SchemaFactory.createForClass(WebhookEvent);

WebhookEventSchema.index({ tenantId: 1, source: 1, dedupeKey: 1 }, { unique: true });
