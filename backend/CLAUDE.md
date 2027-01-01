# Evently backend

**Status: not built.** This folder holds only these instructions until Phase 2 starts. They are the agreed rules for the code to come. Delete this notice when the project exists, and replace the planned commands with real ones.

Node.js, Express, TypeScript strict, Zod, Supabase (PostgreSQL, Auth, Storage). A modular monolith with an API process and a worker.

Read first: `../docs/SYSTEM_ARCHITECTURE.md`, `../docs/DATABASE_SCHEMA.md`, `../docs/SECURITY_DOCUMENTATION.md`. Rules: `../docs/BUSINESS_LOGIC_DOCUMENTATION.md`. Contract: `../docs/API_DOCUMENTATION.md`.

## Commands (planned)

`npm run dev`, `npm run worker`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:integration`, `npm run db:migrate`, `npm run db:types`, `npm run openapi`

## Layers

`routes → controller → service → repository`

- Controllers: HTTP only. No rules, no SQL.
- Services: rules and transactions. No `req` or `res`.
- Repositories: SQL for their own module's tables.
- Call another module through its service, or raise a domain event. Never import its repository.

## Never

1. Use a tenant ID from the request without checking membership.
2. Query outside the tenant transaction helper.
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

`tenant_id not null`, `unique (tenant_id, id)`, composite foreign keys, RLS enabled **and forced**, isolation policy with `with check`, index led by `tenant_id`, standard columns. Migrations only go forward.

## New endpoint

Zod schemas → permission → module check → service → tests for success, validation, permission and wrong tenant → OpenAPI → API document.

## Module dependencies

Payroll → HRMS. Production → inventory and purchasing. Rental → inventory. Vehicles → logistics → inventory. Incentives → HRMS. E-way bills → logistics. Turning a module off never removes history.

## Testing

Integration tests run on real PostgreSQL, never a mocked database. Money, stock and numbering need a concurrency test. Say what you ran; don't claim a test you didn't run, or an integration you haven't verified with the provider.

## Comments

Explain why: accounting, tax, stock and permission decisions, and odd cases. Don't repeat what the code says.

After each milestone update `../docs/DEVELOPMENT_LOG.md`.
