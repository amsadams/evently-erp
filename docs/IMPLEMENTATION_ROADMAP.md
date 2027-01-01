# Implementation roadmap

The ten phases from the requirements, with what each delivers, what it waits for and when it counts as done.

**Now:** Phase 2 is built and tested on a local PostgreSQL. Its Supabase, hosting and email parts wait for accounts. Phases 3 to 10 have not started. No dates are given, because none have been agreed.

## 1. Order of work

```mermaid
flowchart LR
  P1[1 Audit and<br/>architecture] --> P2[2 Core<br/>infrastructure]
  P2 --> P3[3 Core business]
  P3 --> P4[4 Inventory and<br/>logistics]
  P3 --> P5[5 Finance and<br/>compliance]
  P4 --> P5
  P5 --> P6[6 Optional<br/>modules]
  P5 --> P7[7 Integrations]
  P6 --> P8[8 Reporting and<br/>administration]
  P7 --> P8
  P8 --> P9[9 Frontend<br/>integration]
  P9 --> P10[10 Production<br/>readiness]
```

**Recommended change (O8).** Connect the matching screens at the end of each phase from 3 onwards, and use Phase 9 for what remains. If every screen waits until Phase 9, contract mistakes stay hidden until most of the backend exists.

**Posting rules come early.** Invoices are built in Phase 3, but accounting is Phase 5. So the accounts, journal tables and posting service are built in Phase 2 and used from the first invoice. Otherwise Phase 3 data would have no journals and would need repair.

## 2. Definition of done

A module is done only when **all** of these are true:

- [ ] Migration runs on an empty database and on the previous version
- [ ] RLS, tenant foreign keys and indexes in place, and the tenant isolation test covers every new endpoint
- [ ] Business rules unit-tested, including the audit findings that apply
- [ ] Endpoints tested for success, validation, permission and wrong tenant
- [ ] Concurrency tested where money, stock or numbers are involved
- [ ] Audit entries written
- [ ] OpenAPI generated and [API_DOCUMENTATION.md](API_DOCUMENTATION.md) updated
- [ ] [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md) updated with real test results

A successful API response alone is not "done".

## 3. Phases

### Phase 1: Audit and architecture

Delivers this documentation. **Exit:** you approve the architecture and answer open decisions O1 to O4.

### Phase 2: Core infrastructure

| Work | Detail |
|---|---|
| Project | `backend/` with its own `package.json`, strict TypeScript, lint, tests; root `tsconfig.json`, ESLint and Vitest exclude it |
| Supabase | Development and staging projects, migration pipeline, database roles |
| Request pipeline | Correlation ID, auth, tenant, module, permission, validation, errors |
| Identity | Sign-in, refresh, invitations, roles, sessions |
| Tenancy | Tenants, settings, modules, plans and limits, platform administration |
| Shared services | Money, numbering, idempotency, audit, files, outbox, worker, **posting service** |
| CI | Lint, types, tests against a real PostgreSQL, build |

**State**

- Built and tested locally: everything above except the Supabase row. The list of endpoints is in the [API document](API_DOCUMENTATION.md).
- Waiting for accounts: the staging project, running the Supabase sign-in and storage adapters for real, the host, the domain and an email provider.
- Not built yet: enrolling a second factor, which platform administrators need; limits by branch and warehouse, which come with those tables in Phase 3; support access.
- The CI workflow is written, but has not run on GitHub.

**Needs:** O1 to O4, a Supabase account, a domain. **Exit:** two tenants exist; the isolation, escalation and session tests in the [security document](SECURITY_DOCUMENTATION.md#13-tests-that-must-pass) pass. F5, F15, F18, F19 and F23 can't happen through the API: every endpoint declares a permission, or is listed as public.

### Phase 3: Core business

Masters → customers, leads, meetings → events and tasks → quotations → advance requests, invoices, receipts, credit and debit notes → vendors and purchase orders → vendor invoices and payments.

**Needs:** R5 (document numbers). **Exit:** an event goes from lead to part-paid invoice through the API with balanced journals. F1 to F4, F9, F16, F17, F24 and F25 each have a passing test.
**Limit:** tax uses a provisional rule set. **No real invoices until Phase 5 is approved.**

### Phase 4: Inventory and logistics

Items and warehouses → movements and balances → goods receipts, transfers, counts → reservations → dispatch and return → rental orders → vehicles, drivers, trips → consumables → damage.

**Needs:** O5, R11. **Exit:** both logistics workflows run to reconciliation. Fifty simultaneous requests for the last unit give exactly one reservation. F8 and F10 to F14 are fixed.

### Phase 5: Finance and compliance

Chart of accounts → journals and periods → petty cash, expenses → bank reconciliation → GST engine → TDS engine → delivery challans → e-invoice and e-way bill *records* (live connections come in Phase 7).

**Needs:** a chartered accountant, and answers to R1 to R4, R6, R7, R9, R10, R12. **Exit:** your accountant signs off worked examples; the trial balance matches customer, vendor, stock and tax totals. F6 and F7 are fixed.

### Phase 6: Optional modules

Production; HRMS with leave and shifts; payroll; incentives on collection; advanced logistics.
**Needs:** R13 for payroll. **Exit:** each module can be turned on and off without losing data.

### Phase 7: Integrations

Email → payment gateway → WhatsApp → e-invoicing → e-way bills, one provider each, behind adapters.
**Needs:** O6, provider accounts and sandbox keys, R8. **Exit:** each is verified in the provider's sandbox, with forged and repeated webhooks rejected. Until then it is labelled "not verified".

### Phase 8: Reporting and administration

The 40 reports, dashboards, import and export, tenant export, all settings, plan limits.
**Exit:** every financial report matches the ledger on test data.

### Phase 9: Frontend integration

Steps are in the [mapping document](FRONTEND_BACKEND_MAPPING.md#5-how-the-frontend-moves-to-the-api), plus the [new screens](FRONTEND_BACKEND_MAPPING.md#6-screens-that-need-to-be-built).
**Exit:** no demo data in a production build; the existing Playwright suite passes against the API.

### Phase 10: Production readiness

Full regression, security, load and reconciliation tests; restore drill; the [checklist](PRODUCTION_READINESS_CHECKLIST.md).

## 4. Testing plan

| Level | Tool | Covers |
|---|---|---|
| Unit | Vitest | Money, tax, TDS, stock, reservation, permissions, numbering |
| Integration | Vitest with Supertest and real PostgreSQL | Endpoints, transactions, RLS, webhooks, imports |
| End to end | Playwright | The five workflows below, through the screens |
| Security | Automated, plus an outside test | [13 required tests](SECURITY_DOCUMENTATION.md#13-tests-that-must-pass) |
| Load | k6 (proposed) | Lists, reports, imports, simultaneous reservations and payment callbacks |

Database tests never use a mocked database; RLS, locks and constraints are what is being tested.

**Workflows that must pass from start to finish**

1. **Event booking:** customer → event → quotation → approval → advance → reservation → dispatch → event done → returns → final invoice → settlement → profitability
2. **Rental:** reservation → dispatch → transit → venue → return → damage → penalty → settlement
3. **Production:** purchase → receipt → production order → consumption → finished goods → business sale → invoice → payment
4. **Credit sale:** invoice → receivable → part collection → balance → ledger matches
5. **TDS:** vendor invoice → applicability → calculation → journal → net payment → register → reconciliation

Starting load targets, to be confirmed with you: list pages under 300 ms at the 95th percentile with 100,000 rows; 200 users at once; a 10,000-row import under 5 minutes.

## 5. Main risks

| Risk | Response |
|---|---|
| Tax rules wrong or changed | Dated rule data, accountant sign-off, quarterly review |
| Scope: this is several products | Strict phases. Consider launching after Phase 5 with core modules. |
| Frontend expects all data in memory | Move one module at a time; server paging from the start |
| Data leak between tenants | Three layers and an automatic test on every endpoint |
| Demo mistaken for production | Keep the demo notice until Phase 9 ends |
| Provider approval takes weeks | Start payment, WhatsApp and e-invoice registration during Phase 5 |

## 6. What is needed from you

1. Review of these documents
2. Decisions O1 to O8 in the [architecture document](SYSTEM_ARCHITECTURE.md#12-open-decisions)
3. A chartered accountant for R1 to R14 in the [compliance document](COMPLIANCE_RESEARCH.md#6-open-items-for-professional-review)
4. Supabase, hosting and domain accounts, created by you. Keys go into the host's secret store, never into chat or Git.
