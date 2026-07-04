import { Controller, Get, UseGuards } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { TenantAuthGuard } from '../common/tenant-auth.guard';
import { CurrentTenant } from '../common/current-tenant.decorator';
import { TenantDocument } from '../tenants/tenant.schema';
import { Notification, NotificationDocument } from './notification.schema';

@Controller('notifications')
@UseGuards(TenantAuthGuard)
export class NotificationsController {
  constructor(@InjectModel(Notification.name) private notificationModel: Model<NotificationDocument>) {}

  @Get()
  list(@CurrentTenant() tenant: TenantDocument) {
    return this.notificationModel.find({ tenantId: tenant._id }).sort({ createdAt: -1 }).limit(100).lean();
  }
}
