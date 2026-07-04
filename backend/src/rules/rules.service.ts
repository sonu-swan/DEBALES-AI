import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AutomationRule, RuleDocument } from './rule.schema';

@Injectable()
export class RulesService {
  constructor(@InjectModel(AutomationRule.name) private ruleModel: Model<RuleDocument>) {}

  async create(tenantId: Types.ObjectId, dto: Partial<AutomationRule>) {
    return this.ruleModel.create({ ...dto, tenantId });
  }

  async listForTenant(tenantId: Types.ObjectId) {
    return this.ruleModel.find({ tenantId }).sort({ createdAt: -1 }).lean();
  }

  async findOneForTenant(tenantId: Types.ObjectId, id: string) {
    // Scoping by tenantId in the query itself (not just filtering results
    // after fetch) is what makes cross-tenant access impossible even if a
    // caller guesses another tenant's rule id.
    const rule = await this.ruleModel.findOne({ _id: id, tenantId }).lean();
    if (!rule) throw new NotFoundException('Rule not found');
    return rule;
  }

  async update(tenantId: Types.ObjectId, id: string, dto: Partial<AutomationRule>) {
    const rule = await this.ruleModel.findOneAndUpdate({ _id: id, tenantId }, { $set: dto }, { new: true });
    if (!rule) throw new NotFoundException('Rule not found');
    return rule;
  }

  async remove(tenantId: Types.ObjectId, id: string) {
    const res = await this.ruleModel.deleteOne({ _id: id, tenantId });
    if (res.deletedCount === 0) throw new NotFoundException('Rule not found');
    return { deleted: true };
  }
}
