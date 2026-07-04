import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ActionType } from '../rules/rule.schema';
import { Notification, NotificationDocument } from './notification.schema';


@Injectable()
export class ActionDispatcherService {
  private readonly logger = new Logger(ActionDispatcherService.name);

  constructor(
    @InjectModel(Notification.name) private notificationModel: Model<NotificationDocument>,
  ) {}

  async execute(
    tenantId: string,
    actionType: ActionType,
    config: Record<string, any>,
    eventPayload: Record<string, any>,
  ): Promise<Record<string, any>> {
    switch (actionType) {
      case ActionType.NOTIFY_TEAM:
        return this.notifyTeam(tenantId, config, eventPayload);
      case ActionType.CRM_UPDATE:
        return this.crmUpdate(config, eventPayload);
      default:
        throw new Error(`Unknown action type: ${actionType}`);
    }
  }

  private async notifyTeam(
    tenantId: string,
    config: Record<string, any>,
    eventPayload: Record<string, any>,
  ) {
    await this.simulateLatency(150);
    this.maybeFail(config, 'notify_team');

    const message =
      config.messageTemplate?.replace(
        /\{\{(\w+)\}\}/g,
        (_: string, key: string) => String(eventPayload[key] ?? ''),
      ) ?? `New event requires attention: ${JSON.stringify(eventPayload).slice(0, 200)}`;

    const doc = await this.notificationModel.create({
      tenantId,
      channel: config.channel ?? 'sales-team',
      message,
    });

    return { notificationId: doc._id.toString(), channel: doc.channel, message };
  }

  private async crmUpdate(config: Record<string, any>, eventPayload: Record<string, any>) {
    await this.simulateLatency(300);
    this.maybeFail(config, 'crm_update');

    // Simulated write to an external CRM. A real implementation would call
    // e.g. HubSpot/Salesforce's API here with the tenant's stored credentials.
    return {
      crm: config.crmName ?? 'generic-crm',
      externalRecordId: `crm_${Date.now()}`,
      fieldsUpdated: config.fields ?? ['status'],
    };
  }

  private async simulateLatency(ms: number) {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  private maybeFail(config: Record<string, any>, actionName: string) {
    const failureRate = typeof config.failureRate === 'number' ? config.failureRate : 0;
    if (Math.random() < failureRate) {
      throw new Error(
        `Simulated downstream failure for action "${actionName}" (failureRate=${failureRate}). ` +
          `This represents a real-world timeout/5xx from the external system.`,
      );
    }
  }
}
