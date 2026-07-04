import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AutomationRule, RuleSchema } from './rule.schema';
import { Tenant, TenantSchema } from '../tenants/tenant.schema';
import { RulesController } from './rules.controller';
import { RulesService } from './rules.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: AutomationRule.name, schema: RuleSchema },
      { name: Tenant.name, schema: TenantSchema },
    ]),
  ],
  controllers: [RulesController],
  providers: [RulesService],
})
export class RulesModule {}
