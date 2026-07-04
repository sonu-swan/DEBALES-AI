/**
 * Usage:
 *   node scripts/send-webhook.js <tenantSlug> <source> <eventType> <secret> <jsonPayload> [eventId]
 *
 * Example (matches the seeded Acme rule - fires both notify_team and crm_update):
 *   node scripts/send-webhook.js acme-inc shopify order.created acme-webhook-secret \
 *     '{"order_id":"1001","total_price":650}' order-1001
 *
 * Re-run the exact same command (same eventId) to prove duplicate delivery
 * is deduplicated - you'll get { "duplicate": true } back and no new job runs.
 */
const crypto = require('crypto');

const [, , tenantSlug, source, eventType, secret, payloadJson, eventId] = process.argv;

if (!tenantSlug || !source || !eventType || !secret || !payloadJson) {
  console.error('Usage: node send-webhook.js <tenantSlug> <source> <eventType> <secret> <jsonPayload> [eventId]');
  process.exit(1);
}

const body = payloadJson;
const signature = crypto.createHmac('sha256', secret).update(body).digest('hex');

const url = `http://localhost:${process.env.PORT || 3000}/webhooks/${tenantSlug}/${source}`;

const headers = {
  'Content-Type': 'application/json',
  'X-Signature': signature,
  'X-Event-Type': eventType,
};
if (eventId) headers['X-Event-Id'] = eventId;

fetch(url, { method: 'POST', headers, body })
  .then(async (res) => {
    console.log('Status:', res.status);
    console.log(await res.text());
  })
  .catch((err) => {
    console.error('Request failed:', err.message);
    process.exit(1);
  });
