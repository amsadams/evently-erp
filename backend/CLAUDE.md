# Evently backend

**Status: Phase 2 foundation.** Sign-in, companies, staff, roles, modules, files, audit, numbering and posting work and are tested against real PostgreSQL. The Supabase adapters in `src/integrations` have **not** been run against a real project, and no email provider is connected.

Node.js, Express, TypeScript strict, Zod, Supabase (PostgreSQL, Auth, Storage). A modular monolith with an API process and a worker.

Read first: `../docs/SYSTEM_ARCHITECTURE.md`, `../docs/DATABASE_SCHEMA.md`, `../docs/SECURITY_DOCUMENTATION.md`. Rules: `../docs/BUSINESS_LOGIC_DOCUMENTATION.md`. Contract: `../docs/API_DOCUMENTATION.md`.

## Commands

```bash
npm install
npm run dev             # API and worker on port 4000. Needs no Docker, accounts or .env
npm run typecheck
npm run lint
npm test                # starts its own PostgreSQL
npm run db:types        # after changing a migration: regenerates src/database/types.ts
npm run openapi         # writes the contract to openapi.json
npm run build           # then: npm start (API) and npm run worker, with a full .env
npm run db:migrate      # needs DATABASE_DIRECT_URL and the three role URLs
npm run tenant:create   # creates a company and invites its owner
```

`npm run dev` uses local stand-ins for sign-in, storage and email. Demo sign-ins are in `scripts/dev-seed.json`; emails are saved in `.local/mail`. Delete `.local` to start again.

## Layers

`routes → service → repository`

- Routes: declared with `route({…})` in `src/http/route.ts`. The handler is the controller: HTTP only, one service call, no rules, no SQL.
- Services: rules and transactions. No `req` or `res`.
- Repositories: SQL for their own module's tables.
- Call another module through its service, or raise a domain event. Never import its repository.

## Never

1. Use a tenant ID from the request without checking membership.
2. Query outside `db.transaction(ctx, …)`, which sets the company for that transaction.
3. Use the Supabase secret key for business data. Only Auth administration and storage may use it.
4. Update or delete a posted invoice, receipt, journal, stock movement or audit entry. Add a reversing or adjusting record.
5. Put a tax or TDS rate, threshold or section in code.
6. Call an outside provider inside a database transaction. Write to the outbox.
7. Create a receipt from anything but a user action or a verified webhook.
8. Return another tenant's record as `403`. Use `404`.
9. Log passwords, tokens, cookies, bank numbers, PAN or webhook bodies.
10. Swallow a database error.

## Always

- Money as integer paise, `bigint` in the database; quantities `numeric`.
- One business action, one transaction: document, number, journal, stock, audit, outbox.
- `Idempotency-Key` on anything that creates money, stock or numbers.
- Lock rows in a fixed order (item ID, then warehouse ID) to avoid deadlocks.
- Take a document number only when issuing, inside the transaction.
- Check status changes against the module's transition table.
- Maker-checker on approvals. Role rank on staff changes.
- Leave fields the user may not see out of the response.

## New table

`tenant_id not null`, `unique (tenant_id, id)`, composite foreign keys, RLS enabled **and forced**, isolation policy with `with check`, index led by `tenant_id`, standard columns with the `touch` trigger, and only the grants it needs. Migrations only go forward; an applied file can't be edited. Then run `npm run db:types`. `tests/database/rules.test.ts` checks all of this on every table.

## New endpoint

Zod schemas → `access` (a permission, or `member` if the service decides) → `module` if optional → `versioned` and `idempotent` where they apply → service → tests for success, validation, permission and wrong tenant → OpenAPI → API document.

## Module dependencies

Payroll → HRMS. Production → inventory and purchasing. Rental → inventory. Vehicles → logistics → inventory. Incentives → HRMS. E-way bills → logistics. Turning a module off never removes history.

## Testing

Integration tests run on real PostgreSQL, never a mocked database. Money, stock and numbering need a concurrency test. Say what you ran; don't claim a test you didn't run, or an integration you haven't verified with the provider.

## Comments

Explain why: accounting, tax, stock and permission decisions, and odd cases. Don't repeat what the code says.

After each milestone update `../docs/DEVELOPMENT_LOG.md`.
