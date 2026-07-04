import { Controller, Get, Headers, HttpCode, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { WebhooksService } from './webhooks.service';
import { TenantAuthGuard } from '../common/tenant-auth.guard';
import { CurrentTenant } from '../common/current-tenant.decorator';
import { TenantDocument } from '../tenants/tenant.schema';

@Controller('webhooks')
export class WebhooksController {
  constructor(private webhooksService: WebhooksService) {}

  // GET /webhooks?limit=50 — tenant-scoped list for the UI.
  @Get()
  @UseGuards(TenantAuthGuard)
  async list(@CurrentTenant() tenant: TenantDocument, @Query('limit') limit?: string) {
    return this.webhooksService.listForTenant(tenant._id, limit ? parseInt(limit, 10) : 50);
  }

 
  @Post(':tenantSlug/:source')
  @HttpCode(200)
  async receive(
    @Param('tenantSlug') tenantSlug: string,
    @Param('source') source: string,
    @Req() req: Request & { rawBody?: Buffer },
    @Headers('x-signature') signature: string,
    @Headers('x-event-type') eventType: string,
    @Headers('x-event-id') eventId: string,
  ) {
    const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
    return this.webhooksService.ingest(tenantSlug, source, rawBody, signature, eventType, eventId);
  }
}
