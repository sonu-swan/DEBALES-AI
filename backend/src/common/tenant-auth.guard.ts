import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Tenant, TenantDocument } from '../tenants/tenant.schema';

@Injectable()
export class TenantAuthGuard implements CanActivate {
  constructor(@InjectModel(Tenant.name) private tenantModel: Model<TenantDocument>) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const apiKey = req.headers['x-api-key'];
    if (!apiKey) {
      throw new UnauthorizedException('Missing X-Api-Key header');
    }
    const tenant = await this.tenantModel.findOne({ apiKey }).lean();
    if (!tenant) {
      throw new UnauthorizedException('Invalid API key');
    }
    req.tenant = tenant;
    return true;
  }
}
