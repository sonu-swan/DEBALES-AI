import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { WebhooksController } from './webhooks.controller';
import { WebhooksService } from './webhooks.service';
import { WebhookEvent, WebhookEventSchema } from './webhook-event.schema';
import { Tenant, TenantSchema } from '../tenants/tenant.schema';
import { EVENT_PROCESSING_QUEUE } from '../queue/queue.constants';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WebhookEvent.name, schema: WebhookEventSchema },
      { name: Tenant.name, schema: TenantSchema },
    ]),
    BullModule.registerQueue({ name: EVENT_PROCESSING_QUEUE }),
  ],
  controllers: [WebhooksController],
  providers: [WebhooksService],
})
export class WebhooksModule {}
