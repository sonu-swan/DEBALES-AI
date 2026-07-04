import { BadRequestException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectQueue } from '@nestjs/bullmq';
import { Model } from 'mongoose';
import { Queue } from 'bullmq';
import * as crypto from 'crypto';
import { Tenant, TenantDocument } from '../tenants/tenant.schema';
import { WebhookEvent, WebhookEventDocument, WebhookEventStatus } from './webhook-event.schema';
import { EVENT_PROCESSING_QUEUE } from '../queue/queue.constants';

@Injectable()
export class WebhooksService {
  constructor(
    @InjectModel(Tenant.name) private tenantModel: Model<TenantDocument>,
    @InjectModel(WebhookEvent.name) private eventModel: Model<WebhookEventDocument>,
    @InjectQueue(EVENT_PROCESSING_QUEUE) private eventQueue: Queue,
  ) {}

  async ingest(
    tenantSlug: string,
    source: string,
    rawBody: Buffer,
    signatureHeader: string | undefined,
    eventTypeHeader: string | undefined,
    eventIdHeader: string | undefined,
  ) {
    const tenant = await this.tenantModel.findOne({ slug: tenantSlug }).lean();
    if (!tenant) throw new NotFoundException('Unknown tenant');

    this.verifySignature(rawBody, signatureHeader, tenant.webhookSecret);

    let payload: Record<string, any>;
    try {
      payload = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new BadRequestException('Body is not valid JSON');
    }

    const eventType = eventTypeHeader || payload.event_type || payload.type;
    if (!eventType) {
      throw new BadRequestException('Could not determine event type (missing X-Event-Type header and no type field in payload)');
    }

    // Prefer the provider's own event id for dedup; fall back to a content hash
    // so that even providers with no event id still get idempotent handling
    // (re-delivery of byte-identical payloads collapses to one record).
    const dedupeKey = eventIdHeader || crypto.createHash('sha256').update(rawBody).digest('hex');

    let event: WebhookEventDocument;
    let isDuplicate = false;
    try {
      event = await this.eventModel.create({
        tenantId: tenant._id,
        source,
        eventType,
        dedupeKey,
        payload,
        status: WebhookEventStatus.RECEIVED,
      });
    } catch (err: any) {
      if (err.code === 11000) {
        // Exactly-once guarantee: this (tenant, source, dedupeKey) already
        // exists. Re-delivery is acknowledged but not reprocessed.
        isDuplicate = true;
        event = await this.eventModel.findOne({ tenantId: tenant._id, source, dedupeKey });
      } else {
        throw err;
      }
    }

    if (!isDuplicate) {
      await this.eventQueue.add(
        'evaluate-event',
        { eventId: event._id.toString() },
        { jobId: event._id.toString() }, // deterministic id => duplicate add is a no-op at the queue layer too
      );
      await this.eventModel.updateOne({ _id: event._id }, { $set: { status: WebhookEventStatus.QUEUED } });
    }

    return { eventId: event._id.toString(), duplicate: isDuplicate };
  }

  async listForTenant(tenantId: any, limit: number) {
    return this.eventModel
      .find({ tenantId }) // hard server-side scope; never derived from client input
      .sort({ createdAt: -1 })
      .limit(Math.min(limit, 200))
      .lean();
  }

  private verifySignature(rawBody: Buffer, signatureHeader: string | undefined, secret: string) {
    if (!signatureHeader) {
      throw new UnauthorizedException('Missing X-Signature header');
    }
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

    const provided = Buffer.from(signatureHeader);
    const expectedBuf = Buffer.from(expected);
    const valid =
      provided.length === expectedBuf.length && crypto.timingSafeEqual(provided, expectedBuf);

    if (!valid) {
      throw new UnauthorizedException('Invalid webhook signature');
    }
  }
}
