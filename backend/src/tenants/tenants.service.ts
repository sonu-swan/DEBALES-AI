import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Tenant, TenantDocument } from './tenant.schema';

@Injectable()
export class TenantsService {
  constructor(@InjectModel(Tenant.name) private tenantModel: Model<TenantDocument>) {}

  // NOTE: this exposes apiKey/webhookSecret in a public list, which is only
  // acceptable because this is a stub "login as tenant X" affordance for the
  // reviewer UI, explicitly out of scope for real auth per the brief. A real
  // system would never expose secrets this way.
  async listForDemoLogin() {
    return this.tenantModel.find().select('name slug apiKey webhookSecret').lean();
  }
}
