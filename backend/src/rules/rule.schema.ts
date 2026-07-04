import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type RuleDocument = AutomationRule & Document;

export enum ConditionOperator {
  EQUALS = 'equals',
  GREATER_THAN = 'greater_than',
  CONTAINS = 'contains',
}

export class RuleCondition {
  @Prop({ required: true })
  field: string; // dot-path into the payload, e.g. "total_price" or "customer.country"

  @Prop({ required: true, enum: ConditionOperator })
  operator: ConditionOperator;

  @Prop({ required: true, type: Object })
  value: any;
}

export enum ActionType {
  CRM_UPDATE = 'crm_update',
  NOTIFY_TEAM = 'notify_team',
}

export class RuleAction {
  @Prop({ required: true, enum: ActionType })
  type: ActionType;

  @Prop({ type: Object, default: {} })
  config: Record<string, any>;
}

@Schema({ timestamps: true })
export class AutomationRule {
  _id: Types.ObjectId;

  @Prop({ required: true, index: true })
  tenantId: Types.ObjectId;

  @Prop({ required: true })
  name: string;

  @Prop({ required: true })
  source: string;

  @Prop({ required: true })
  eventType: string;

  @Prop({ type: [Object], default: [] })
  conditions: RuleCondition[];

  @Prop({ type: [Object], default: [] })
  actions: RuleAction[];

  @Prop({ default: true })
  enabled: boolean;
}

export const RuleSchema = SchemaFactory.createForClass(AutomationRule);
RuleSchema.index({ tenantId: 1, source: 1, eventType: 1, enabled: 1 });
