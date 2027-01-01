# System architecture

How the Evently SaaS is put together.

**Status: the frontend is built. The backend's foundation is built and tested locally** (request pipeline, tenancy, access, shared services, worker). Business modules, integrations and hosting are still a design.

## 1. Goals

1. Many independent event companies on one platform, with no path between their data.
2. Money, tax and stock that can be traced, reconciled and never silently changed.
3. The current screens keep working as they do today.
4. One deployable backend a small team can run.
5. Payment, messaging and tax providers can be swapped without touching business rules.

## 2. Overview

```mermaid
flowchart LR
  subgraph Browser
    PWA[Evently PWA<br/>Next.js]
    PUB[Public pages<br/>quote, feedback, store]
  end
  subgraph Backend
    API[Express API<br/>/api/v1]
    WRK[Worker<br/>jobs and outbox]
  end
  subgraph Supabase
    AUTH[Auth]
    DB[(PostgreSQL<br/>RLS)]
    STO[Storage]
  end
  EXT[Providers<br/>payments, WhatsApp, email, e-invoice, e-way bill]
  PWA --> API
  PUB --> API
  API --> AUTH
  API --> DB
  API --> STO
  WRK --> DB
  WRK --> STO
  WRK --> EXT
  EXT -- signed webhooks --> API
```

**The browser talks only to the Express API.** It never queries Supabase tables. This gives one place for authorisation, validation and audit, and keeps the database schema private.

## 3. Shape of the backend

A **modular monolith**: one codebase, two processes (API and worker), one database. Microservices would add distributed transactions to a system whose hardest problem is keeping money and stock consistent.

```
backend/
  src/
    config/         environment parsing
    database/       pool, transaction helper, migration runner, generated types
    http/           route definition, request pipeline, OpenAPI
    modules/        one folder per business module
    integrations/   sign-in, storage, email; later payments, whatsapp, einvoice, ewaybill
    jobs/           outbox worker, handlers, clean-up
    shared/         money, numbering, posting, audit, idempotency, outbox, permissions
    app.ts  services.ts  main.ts (API)  worker.ts
  supabase/migrations/   scripts/   tests/
```

Each module has the same files:

| File | Does | Must not |
|---|---|---|
| `*.routes.ts` | Declares each route: who may use it, its schemas, and a handler that calls one service | Contain rules, or touch the database |
| `*.service.ts` | Business rules and transactions | Know about HTTP |
| `*.repository.ts` | SQL for this module's tables | Apply business rules |
| `*.schemas.ts` | Zod schemas, when the routes file would get long | |

**Module boundaries.** A module may call another module's *service*, never its repository or tables. If two modules need each other, one raises a domain event. Lint rules enforce this.

## 4. Life of a request

```mermaid
sequenceDiagram
  participant B as Browser
  participant M as Middleware
  participant S as Service
  participant D as PostgreSQL
  B->>M: POST /invoices/:id/issue<br/>Bearer token, Idempotency-Key
  M->>M: correlation id, size and rate limits
  M->>M: verify token signature
  M->>D: active membership, role, module
  M->>M: permission and Zod validation
  M->>S: context and typed input
  S->>D: BEGIN, set tenant and user
  S->>D: lock number series, post invoice,<br/>journal, audit, outbox
  S->>D: COMMIT
  S-->>B: 200 with data
  Note over D: Worker reads the outbox:<br/>PDF, email, e-invoice
```

Order: correlation ID → security headers → CORS → rate limit → body limit → authentication → tenant → permission → module → version → validation → idempotency key → handler → response schema → error handler. Permission comes before module, so someone without it learns nothing else.

## 5. Tenancy

Tenant isolation is enforced **three times**, so one mistake isn't enough to leak data.

| Layer | Control |
|---|---|
| API | The tenant comes from the user's verified membership. An `X-Tenant-Id` header only *chooses between* the user's own memberships. |
| Database | Row Level Security on every tenant table, using a tenant ID set for the transaction. The API's database role cannot bypass it. |
| Schema | Foreign keys include `tenant_id`, so a row can't point at another tenant's record |

The same context applies to jobs (each carries a tenant ID and runs inside the same transaction helper), files (paths start with the tenant ID) and cache keys.

SQL is in [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md#2-tenant-isolation); the threat view is in [SECURITY_DOCUMENTATION.md](SECURITY_DOCUMENTATION.md).

**Platform administration** is a separate route group (`/platform`), permission set and database role. A platform administrator does not automatically see tenant business data. Support access needs a reason, expires, and is written to the tenant's own audit log.

## 6. Modules and dependencies

```mermaid
flowchart TD
  core[Core: tenants, staff, masters, files, audit, notifications]
  core --> crm[CRM and events]
  crm --> sales[Quotations and billing]
  core --> inv[Inventory]
  core --> purch[Purchasing]
  purch --> inv
  sales --> acc[Accounting base]
  purch --> acc
  inv --> rental[Rental]
  inv --> log[Logistics]
  log --> veh[Vehicles and drivers]
  inv --> prod[Production]
  purch --> prod
  core --> hr[HRMS]
  hr --> pay[Payroll]
  acc --> pay
  hr --> inc[Incentives]
  sales --> inc
  sales --> gw[Payment gateway]
  sales --> ein[E-invoicing]
  log --> ewb[E-way bills]
```

Core, CRM and events, sales, purchasing, inventory and the accounting base are always on. The 14 optional modules:

| Module key | Needs | Turned off means |
|---|---|---|
| `rental` | inventory, reservations | No new rental orders; store closed |
| `production` | inventory, purchasing | No new production orders |
| `hrms` | none | Attendance, leave and shifts hidden |
| `payroll` | `hrms` | No new payroll runs |
| `incentives` | `hrms` (employee records) | No new accruals |
| `logistics` | inventory | Dispatch stays available without trips |
| `vehicles` | `logistics` | No trips or vehicle costs |
| `petty_cash` | accounting base | No new petty cash entries |
| `advanced_accounting` | accounting base | Manual journals and reconciliation hidden. Automatic posting continues. |
| `payment_gateway` | billing | No new links. Webhooks for existing links are still accepted. |
| `whatsapp` | none | Falls back to email and in-app |
| `einvoicing` | billing, GST registration | No new IRN requests |
| `eway_bills` | `logistics` | No new e-way bills |
| `advanced_reporting` | none | Core registers stay |

Rules: the registry lives in code; each tenant's state is in `tenant_modules`; a module can't be turned off while an active module needs it; **turning a module off never deletes or hides history from the audit log**; the API checks the module on every call and answers `403 MODULE_DISABLED`.

## 7. Transactions, events and jobs

**One business action is one database transaction.** Issuing an invoice writes the document, its number, tax lines, journal, audit entry and outbox row together, or not at all.

**Nothing external happens inside a transaction.** Sending, PDFs and government calls are triggered by an `outbox_events` row that the worker picks up after commit. Handlers can run twice, so each is idempotent.

| Job | Trigger |
|---|---|
| Render and store a PDF | Document issued |
| Send email, WhatsApp, in-app | Outbox |
| Payment webhook processing | Verified webhook stored |
| IRN and e-way bill requests | Document issued, if rules say so |
| Alerts and reminders (today's `syncAlerts`, `syncReminders`) | Every few minutes, per tenant |
| Expire quotations, payment links, trials | Hourly |
| Imports, large exports, tenant exports | User request |
| Reconcile balances against movements and journals | Nightly |

## 8. Files and documents

- Supabase Storage, **private buckets only**, paths `tenant/{tenantId}/{kind}/{fileId}`.
- Upload: the API checks permission, type and size, then issues a short-lived upload link. The worker checks the real file type before the file can be used.
- Download: the API checks permission, then issues a short-lived link.
- Issued documents are stored as the data snapshot **and** the rendered PDF with its checksum. A later template change can't alter an issued invoice.

## 9. Scaling

| Concern | Approach |
|---|---|
| API load | Stateless processes; add more |
| Connections | Pooled, with a small pool per process |
| Lists | Server-side paging with a maximum size; keyset paging for movements, journals and audit |
| Reports | SQL aggregation on indexed columns. Large ones run as jobs and produce a file. Summary tables only where measurement shows the need. |
| Growing tables | `audit_logs`, `stock_movements`, `journal_lines` are designed so they can be partitioned by month later |
| Caching | None for permissions, modules or membership: a change must apply on the next request. Never balances. |
| Rate limits | Counted in each process. Add a shared store before running several API instances. |

## 10. Observability

Structured JSON logs with correlation ID, tenant ID, user ID, route, status and duration. Error tracking with personal data removed. Metrics for latency, error rate, pool use, queue depth and age, webhook failures. Health endpoints: `/health/live` and `/health/ready`.

## 11. Decisions

| # | Decision | Why | Alternative rejected |
|---|---|---|---|
| D1 | Modular monolith | Money and stock need shared transactions | Microservices |
| D2 | Browser uses only the Express API | One enforcement point | Supabase client in the browser with RLS alone |
| D3 | SQL through a direct Postgres connection | Multi-step transactions and row locks. The Supabase data API handles one statement at a time. | `supabase-js` for data |
| D4 | Kysely as typed query builder | Real SQL with types, no hidden queries | A full ORM |
| D5 | `supabase-js` with the secret key only for Auth admin and Storage | It bypasses RLS, so its use is kept to two files | Using it everywhere |
| D6 | Integer paise in `bigint` | Already the convention; exact | Decimals or floats |
| D7 | Append-only stock and journal tables, balances updated in the same transaction | Traceable and fast to read | Balances only |
| D8 | Outbox table with our own small worker (`for update skip locked`) | No Redis to run; the event commits with the data. Choose a job library when scheduled jobs are needed. | Calling providers in the request; pg-boss for now |
| D9 | Refresh token in an `httpOnly` cookie, short-lived access token in memory | A script injection can't steal a long-lived session | Tokens in `localStorage` |
| D10 | Proforma and advance request are not invoices | Separates requests for money from statutory documents | Today's single `invoices` collection |
| D11 | Routes are declared as data, and the handler is the controller | A route can't exist without saying who may use it; tests and OpenAPI read the same list | Express routers with hand-ordered middleware |
| D12 | Our own migration runner, with a checksum for each file | Runs the same on a laptop, in CI and on Supabase, and sets role passwords without storing them | Supabase CLI, which needs Docker locally |
| D13 | Tables in the `erp` schema, not `public` | Supabase's public data API doesn't serve them by default | `public` with every grant removed |
| D14 | Each access token needs an open session row in our database | Sign-out and "end session" work at once, not when the token expires | Waiting for the token to expire |
| D15 | Tests and `npm run dev` use a real PostgreSQL from npm | No Docker, and never a pretend database | Local Supabase |

## 12. Open decisions

These need your answer. The recommendation is used until you say otherwise. Phase 2 was built on the recommendations for O1 to O4.

| # | Question | Recommendation | Needed by |
|---|---|---|---|
| O1 | Where does Express run? The frontend is on Cloudflare Workers; the backend needs a long-running Node process and worker. | A container host in or near India, in the same region as Supabase | Phase 2 |
| O2 | Supabase region | Mumbai, if offered on your plan | Phase 2, hard to change later |
| O3 | Domain. Secure cookies need the app and API under one domain you own. `workers.dev` won't do. | `app.yourdomain` and `api.yourdomain` | Phase 2 |
| O4 | Can one person belong to several companies? | Yes; the schema allows it | Phase 2 |
| O5 | Inventory valuation method | Weighted average as default, set per tenant, locked after first posting | Phase 4 |
| O6 | First payment, WhatsApp and e-invoice providers | One of each, behind adapters | Phase 7 |
| O7 | Plans, prices and limits | Needed from you | Before launch |
| O8 | Connect screens after each phase, or all in Phase 9 as the PRD lists? | After each phase. Problems show up while they are cheap to fix. | Phase 3 |
