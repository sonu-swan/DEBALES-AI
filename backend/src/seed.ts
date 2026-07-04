/* eslint-disable no-console */
import mongoose from 'mongoose';
import { TenantSchema } from './tenants/tenant.schema';
import { RuleSchema, ActionType, ConditionOperator } from './rules/rule.schema';

async function seed() {
  const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/debales';
  await mongoose.connect(uri);

  const TenantModel = mongoose.model('Tenant', TenantSchema);
  const RuleModel = mongoose.model('AutomationRule', RuleSchema);

  await TenantModel.deleteMany({});
  await RuleModel.deleteMany({});

  const acme = await TenantModel.create({
    slug: 'acme-inc',
    name: 'Acme Inc',
    apiKey: 'acme-demo-key',
    webhookSecret: 'acme-webhook-secret',
  });

  const globex = await TenantModel.create({
    slug: 'globex-corp',
    name: 'Globex Corp',
    apiKey: 'globex-demo-key',
    webhookSecret: 'globex-webhook-secret',
  });

  // Acme: "when a Shopify order is created for more than $500, notify sales AND update CRM"
  // The CRM action is deliberately configured with failureRate 1 so a reviewer
  // can immediately see a failed job in the UI and use Replay on it.
  await RuleModel.create({
    tenantId: acme._id,
    name: 'High value Shopify order -> notify + CRM (CRM demoed as failing)',
    source: 'shopify',
    eventType: 'order.created',
    conditions: [{ field: 'total_price', operator: ConditionOperator.GREATER_THAN, value: 500 }],
    actions: [
      {
        type: ActionType.NOTIFY_TEAM,
        config: { channel: 'sales-team', messageTemplate: 'New order {{order_id}} for ${{total_price}}' },
      },
      {
        type: ActionType.CRM_UPDATE,
        config: { crmName: 'demo-crm', fields: ['stage', 'amount'], failureRate: 1 },
      },
    ],
    enabled: true,
  });

  // Globex: a rule that always succeeds, to show the happy path too.
  await RuleModel.create({
    tenantId: globex._id,
    name: 'Failed payment -> notify billing team',
    source: 'stripe',
    eventType: 'payment.failed',
    conditions: [{ field: 'currency', operator: ConditionOperator.EQUALS, value: 'usd' }],
    actions: [
      {
        type: ActionType.NOTIFY_TEAM,
        config: { channel: 'billing-team', messageTemplate: 'Payment failed for customer {{customer_id}}' },
      },
    ],
    enabled: true,
  });

  console.log('Seeded tenants:');
  console.log(`  Acme Inc      slug=acme-inc      apiKey=acme-demo-key      webhookSecret=acme-webhook-secret`);
  console.log(`  Globex Corp   slug=globex-corp   apiKey=globex-demo-key   webhookSecret=globex-webhook-secret`);
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
