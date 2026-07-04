# Debales Automation Engine

A multi-tenant service that ingests webhooks from external platforms (Shopify, Stripe, CRMs, custom apps), evaluates tenant-configured automation rules against them, and dispatches actions — reliably, idempotently, and with full observability.

Stack: **NestJS**, **BullMQ + Redis**, **MongoDB (Mongoose)**, plain HTML/JS read-only console.

---

## 1. How to run it

```bash
docker compose up --build
```

This starts Mongo, Redis, and the backend on `http://localhost:3000`. On boot the backend seeds two demo tenants and two demo rules (see `backend/src/seed.ts`).

Open **http://localhost:3000** for the ops console. Use the "Logged in as" dropdown to switch tenants — this is the stub auth called for in the brief (a real system would replace `X-Api-Key` with a signed session, but the *isolation* mechanism, described below, would not change).

To fire a realistic, correctly-signed webhook:

```bash
cd backend
node scripts/send-webhook.js acme-inc shopify order.created acme-webhook-secret \
  '{"order_id":"1001","total_price":650}' order-1001
```

This matches the seeded Acme rule ("Shopify order over $500 → notify sales + update CRM"). Watch the console: a `notify_team` job succeeds, a `crm_update` job fails (deliberately seeded with `failureRate: 1` so you can see the failure path and hit **Replay**).

Re-run the *exact same command* (same `order-1001` event id) — you'll get `{"duplicate":true}` back and no new rows appear anywhere. That's the exactly-once ingestion guarantee.

Local dev without Docker: run `redis-server` and a local `mongod`, then in `backend/`: `npm install`, `npm run seed`, `npm run start:dev`.

---

## 2. Architecture

```
External platform (Shopify, Stripe, ...)
        │  POST /webhooks/:tenantSlug/:source   (HMAC-signed)
        ▼
┌───────────────────────┐
│ WebhooksController     │  verify signature → hash/upsert dedupe key → 200 fast
│ WebhooksService         │
└──────────┬─────────────┘
           │ enqueue (jobId = event._id)
           ▼
   [ event-processing queue ]  (BullMQ / Redis)
           │
           ▼
┌───────────────────────┐
│ EventProcessor          │  atomic claim → load matching rules → evaluate
│ RuleEngineService        │  conditions → upsert JobExecution per (rule,action)
└──────────┬─────────────┘
           │ enqueue (jobId = jobExecution._id)
           ▼
   [ action-dispatch queue ]  (BullMQ / Redis)
           │
           ▼
┌───────────────────────┐
│ ActionProcessor          │  atomic claim → ActionDispatcherService.execute()
│ ActionDispatcherService  │  → notify_team / crm_update (simulated downstream calls)
└──────────┬─────────────┘
           │ status written back
           ▼
    MongoDB: WebhookEvent / AutomationRule / JobExecution / Notification
           │
           ▼
   Ops console (read-only, tenant-scoped, polls REST API every 4s)
```

Two queues, not one, on purpose: a webhook event can fan out into *N* actions across *M* matched rules. Keeping "evaluate" and "dispatch a single action" as separate queue stages means:
- one slow/failing action doesn't block evaluation of the next event
- each action gets its own retry/backoff and its own visible status
- replay can target a single failed action, not the whole event

---

## 3. Reliability, point by point

### 3.1 Exactly-once ingestion (re-delivery safe)

- Every inbound webhook is verified with an HMAC-SHA256 signature (`X-Signature` header) checked against a per-tenant secret using `crypto.timingSafeEqual`. Unsigned or mis-signed requests are rejected with 401 **before anything is written to Mongo**.
- Idempotency key: the provider's own event id (`X-Event-Id`) if present, else a SHA-256 hash of the raw body. This is combined with `(tenantId, source)` into a **unique compound index** on `WebhookEvent`. A duplicate delivery hits `E11000` on insert; the service catches that, looks up the existing document, and returns `{ duplicate: true }` without re-enqueuing anything. This is enforced at the database layer, not just "checked" in application code — even two concurrent requests racing on the same event id can't both succeed.
- The BullMQ job for that event uses `jobId = event._id`, so even if application code somehow tried to enqueue twice, BullMQ itself treats the second `add()` as a no-op.
- The HTTP handler does zero rule evaluation or downstream I/O — verify, dedupe-insert, enqueue, return. That's the fast-ack contract external platforms need to stop retrying.

### 3.2 Crash-safe async processing (no double-processing, no silent drops)

BullMQ jobs are persisted in Redis and are only removed from the "active" state when the worker explicitly acknowledges completion. If a worker process is killed mid-job, the job's lock expires and BullMQ redelivers it to another worker — this is out of the box, not something we simulate.

The part *we* own is making that redelivery safe:

- **EventProcessor** claims a `WebhookEvent` with `findOneAndUpdate({_id, status: {$ne: PROCESSED}}, {$set:{status: QUEUED}})`. If the document is already `PROCESSED`, a redelivered job returns immediately — no re-evaluation, no duplicate side effects.
- Within evaluation, each `(webhookEvent, rule, actionIndex)` triple is **upserted** into `JobExecution` behind a unique compound index. If a crash happens after creating 2 of 3 JobExecutions but before marking the event `PROCESSED`, the retry re-enters the loop, and the upsert on the first two is a no-op (matched by the existing `_id`) while the third is created for the first time. No duplicate JobExecution rows are possible, ever.
- **ActionProcessor** claims a `JobExecution` with `findOneAndUpdate({_id, status: {$in:[PENDING,FAILED]}}, {$set:{status: RUNNING}, $inc:{attempts:1}})`. A worker crash after this line but before the downstream call finishes is the one honest gap in an at-least-once system: the action *might* run twice against the real CRM. This is inherent to any at-least-once delivery system talking to a non-transactional external API, and the standard mitigation — which we leave as a config hook (`actionConfig`) rather than over-engineering — is for the downstream call itself to be idempotent (e.g. an upsert keyed by `webhookEventId`, which the CRM action already receives).
- Failures don't disappear. If the downstream call throws, we write `status: FAILED` + the real error message to Mongo, **then rethrow** so BullMQ applies its retry/backoff policy. Only after retries are exhausted does the job sit permanently as `FAILED` — visible, not silently dropped.

### 3.3 Automation rule evaluation

A rule is `{ tenantId, source, eventType, conditions[], actions[] }`. Conditions are ANDed together; three operators are implemented (`equals`, `greater_than`, `contains`), each resolving a dot-path into the payload (`customer.country`) so nested fields work without a dedicated query language. This is intentionally the minimum that's *correct*, per the brief's own steer ("three working operators beats ten broken ones").

Two action types are implemented, each representing a real class of downstream integration:
- `notify_team` — writes a `Notification` record (stands in for Slack/email), with a templated message (`{{order_id}}` interpolation from the payload).
- `crm_update` — simulates a write to an external CRM, with a configurable `failureRate` per rule-action so failure handling is demonstrable on demand rather than by chance. (The seeded Acme rule sets `failureRate: 1` specifically so a reviewer sees a real failed job immediately.)

Both go through the same `ActionProcessor` claim → execute → record path, so adding a third action type is a matter of adding one case to `ActionDispatcherService.execute()` — no changes to queueing, retries, or observability.

### 3.4 Visibility & recovery

Every rule/action dispatch is one `JobExecution` document: status (`pending/running/success/failed`), attempt count, the real error message on failure, the result payload on success, timestamps. The ops console lists these per tenant, filterable by status, with a **Replay** button on failed rows that calls `POST /jobs/:id/replay` — which resets status to `pending` and re-enqueues, going through the exact same claimed-execution path as a first attempt (no special-cased "replay logic" to keep in sync with the real one).

`WebhookEvent` rows are visible too, so a tenant can trace: *event arrived → N rules matched → N action jobs, here's each one's outcome*.

### 3.5 Tenant isolation (server-enforced)

- Every tenant-scoped collection (`WebhookEvent`, `AutomationRule`, `JobExecution`, `Notification`) carries a `tenantId` and every query includes it as a hard filter — not applied post-hoc, but baked into the Mongoose query itself (`findOne({_id: id, tenantId})`), so guessing another tenant's document id returns 404, not someone else's data.
- `TenantAuthGuard` resolves `X-Api-Key` → `Tenant` document server-side and attaches it to `req.tenant`. Every controller reads `@CurrentTenant()`, never a `tenantId` supplied by the client in a body or query param — so there is no field a malicious or buggy client could set to read across tenants.
- The webhook ingestion path is scoped by the `:tenantSlug` URL segment and the tenant's own `webhookSecret` (a request signed with tenant A's secret cannot be attributed to tenant B, since the signature is verified against the secret looked up *from the slug in the URL*, and every downstream document is written with that resolved tenant's `_id`).

---

## 4. Data model

| Collection | Purpose |
|---|---|
| `Tenant` | `slug`, `apiKey` (stub auth), `webhookSecret` (HMAC) |
| `WebhookEvent` | one row per unique inbound webhook; `status`, `dedupeKey`, raw `payload` |
| `AutomationRule` | tenant's configured trigger + conditions + actions |
| `JobExecution` | one row per (event, rule, action) dispatch; the audit/replay unit |
| `Notification` | side-effect record of the `notify_team` action |

## 5. API surface

```
POST /webhooks/:tenantSlug/:source        public, HMAC-signed        ingest an event
GET  /webhooks                            X-Api-Key required         list this tenant's events
GET  /tenants                             public (demo login list)   tenant name/slug/apiKey for the UI switcher
GET  /rules /rules/:id                    X-Api-Key required         list/get rules
POST /rules  PUT /rules/:id  DELETE ...    X-Api-Key required         manage rules
GET  /jobs  GET /jobs/:id                 X-Api-Key required         list/get job executions (filter ?status=)
POST /jobs/:id/replay                     X-Api-Key required         re-enqueue a failed/pending job
GET  /notifications                       X-Api-Key required         list sent notifications
```

## 6. Deliberate scope cuts (per the brief)

- Auth is a stub API-key → tenant lookup, not a real session/JWT system.
- UI is a single static HTML page polling REST, no build step, no auth flows, no editing (rule CRUD is via the API only).
- Three condition operators, two action types — enough to prove the engine works end-to-end; adding more of either is additive, not architectural.
- `docker-compose.yml` is dev-grade (no replica sets, no Redis persistence tuning, no TLS) — sufficient to demonstrate the system, not a production deployment.
