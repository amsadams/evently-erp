# Project audit

What exists in the Evently ERP repository today, what it can't do, and what has to be fixed rather than copied when the backend is built.

- **Audited:** 2 January 2027, commit `5c61c4b` (`main` after PR 2, ERP v3)
- **Method:** reading the source: types, services, calculations, stores, validation, permissions and navigation in full; screens by their imports, tabs and permission checks
- **Not done:** no new test run for this audit. The last full run, before v3 was merged, passed 35 unit and 100 Playwright tests

## 1. Summary

Evently is a complete, working **frontend**. There is no server, database, API or real sign-in. Every record lives in one `localStorage` entry in one browser.

| Question | Answer |
|---|---|
| Can two people share data? | No. Each browser has its own copy. |
| Is access control real? | No. It runs in the browser, where the user can change it. |
| Is it multi-tenant? | No. One company, one GSTIN, no branches. |
| Is the UI separated from storage? | Mostly. All business writes go through `src/services`. Reads do not: 57 UI files read the store directly. |
| Are the business rules reusable? | Largely. Calculations are pure functions with unit tests. Section 7 lists the ones to correct first. |

The main integration cost is **reads, not writes**. Screens expect the whole database in memory, synchronously. See [FRONTEND_BACKEND_MAPPING.md](FRONTEND_BACKEND_MAPPING.md#5-how-the-frontend-moves-to-the-api).

## 2. Technology

| Area | In use |
|---|---|
| Framework | Next.js 16.5.3 (App Router, Turbopack), React 19.3, TypeScript strict |
| UI | Tailwind CSS v4, Radix primitives, dnd-kit, Recharts 3 |
| Tables and forms | TanStack Table 8, React Hook Form, Zod 4 |
| State | Zustand 5 (persist) with Immer |
| Documents | jsPDF with autotable, pdf.js for preview; all in the browser |
| PWA | Hand-written service worker, offline page, install prompt |
| Hosting | Cloudflare Workers through `@opennextjs/cloudflare` |
| Tests | Vitest 5, Playwright 1.64 |

There are no API routes (`route.ts`), no HTTP client and no external integrations. `NEXT_PUBLIC_API_BASE_URL` is declared in `.env.example` but nothing reads it.

## 3. Structure

About 14,000 lines of TypeScript under `src/`.

| Folder | Holds |
|---|---|
| `src/app/(app)` | Signed-in screens, behind the app shell |
| `src/app/login`, `offline`, `share/*`, `store` | Public pages |
| `src/features` | Larger screen pieces: event tabs, quotation editor, billing, settings, rental store |
| `src/components` | UI primitives, data table, layout, entity dialogs |
| `src/services` | Every business write, plus permission checks, audit and notifications |
| `src/lib/calculations` | Pure rules: money, quotes, invoices, finance, stock, conflicts, reports |
| `src/lib/validation`, `src/lib/share.ts` | Zod schemas for forms and for anything decoded from a link |
| `src/lib/documents` | Document snapshot builders and the PDF renderer |
| `src/stores` | The browser database, session, UI state |
| `src/mock-data` | Demo data, and the upgrade path for older saves |
| `src/types/index.ts` | All domain types |

**Data flow today:** screen → `useDB()` to read; screen → service → `authorize()` → `mutate()` → audit and notification → `localStorage`.

## 4. Screens

38 pages: 32 signed-in, 6 public or utility. The full screen-to-backend map is in the [mapping document](FRONTEND_BACKEND_MAPPING.md#2-screens).

| Group | Screens |
|---|---|
| Overview | Dashboard with per-user widgets |
| CRM | Leads (board, list), clients, meetings with minutes |
| Operations | Events (table, pipeline, calendar), event wizard, calendar, tasks, departments, inventory and rentals |
| Vendors | Vendors, work orders |
| Sales and finance | Quotations, invoices and payments, finance |
| Team | Attendance, incentives |
| Records | Masters, 17 registers, 5 ledgers |
| Insights | 24 reports, client feedback, documents |
| System | Notifications, settings (14 tabs), account |
| Public | Login, quotation link, feedback link, rental store, offline page |

An event has 11 tabs: overview, functions and timeline, departments, vendors, quotes and finance, tasks, guests and RSVP, run of show, stock and rentals, documents, activity.

## 5. Data held today

37 collections, all in the `evently-erp-demo-v2` entry. Demo row counts:

| Collection | Rows | Collection | Rows | Collection | Rows |
|---|---|---|---|---|---|
| `settings` | 1 object | `bills` | 5 | `documents` | 25 |
| `roles` | 5 | `quotations` | 8 | `credentials` | 6 |
| `users` | 6 | `salesOrders` | 6 | `attendance` | 65 |
| `departments` | 10 | `invoices` | 11 | `incentiveRules` | 3 |
| `eventTypes` | 6 | `payments` | 15 | `incentives` | 4 |
| `clients` | 10 | `expenses` | 11 | `meetings` | 7 |
| `communications` | 4 | `tasks` | 26 | `priceLists` | 4 |
| `leads` | 6 | `inventory` | 12 | `venues` | 8 |
| `events` | 10 | `allocations` | 13 | `guests` | 12 |
| `vendors` | 10 | `movements` | 5 | `runOfShow` | 8 |
| `catalogue` | 44 | `notifications` | 1 | `feedback` | 2 |
| `assignments` | 21 | `audit` | 3 | `rentalBookings` | 3 |
| | | | | `dashboardLayouts` | 1 object |

**Good conventions to keep**

- Money is integer paise everywhere.
- Quotation versions, agreement snapshots and documents are kept, not overwritten.
- Anything decoded from a link is size-capped and validated.
- Notifications carry a dedupe key, so a repeated check doesn't repeat the alert.

## 6. Access control today

Five roles and 19 permission codes. `authorize(code)` runs at the top of nearly every write; `ROUTE_PERMISSIONS` hides screens.

| Role | Holds |
|---|---|
| Administrator | Everything |
| Manager | Everything except `settings.manage` |
| Coordinator | Events, clients, vendors, quotes (read, write), tasks, stock |
| Finance | Read on events, clients, vendors, quotes; finance, reports, audit, incentives |
| Viewer | Read on events, clients, vendors, quotes; can also edit tasks |

Sign-in uses PBKDF2-SHA256 (120,000 iterations), lockout after 5 failures, idle sign-out after 30 minutes and forced change of temporary passwords. It is well built for a demo, but the hashes sit in the same browser as the person signing in. **None of it is a security boundary.**

## 7. Findings to fix, not copy

These 25 were confirmed in the code at commit `5c61c4b`. F1, F2, F3 and F15 have since been fixed in the frontend; the other 21 are open. The backend must implement the corrected rule, given in [BUSINESS_LOGIC_DOCUMENTATION.md](BUSINESS_LOGIC_DOCUMENTATION.md).

### Money and tax

| ID | Finding | Where | Effect |
|---|---|---|---|
| F1 | **Fixed 2 January 2027.** An advance can be applied when the invoice is created or later, and is shown separately until then. Before: An advance paid against a proforma is never applied to the final tax invoice. Receivables count only payments linked to tax invoices. | `finance.ts`, `eventAdvance` and `planAdvance` | None now, in the demo. |
| F2 | **Fixed 2 January 2027.** Credit notes reverse GST in proportion. Before: Credit notes are created with a 0% tax rate. | `invoice.ts`, `creditNoteParts` | None now, in the demo. |
| F3 | **Fixed 2 January 2027.** All credit notes together are capped, and lower the balance. Before: Each credit note is checked against the invoice total, not against earlier credit notes, and never lowers the invoice balance. | `finance.ts`, `invoiceCreditLeft` | None now, in the demo. |
| F4 | A draft invoice takes a number from the series. | `sales.ts`, `createInvoice` | Abandoned drafts use up statutory numbers. |
| F5 | Numbers such as `INV/2026-27/0012` are already 16 characters. | `seed.ts`, numbering | No room beyond 9999 if the 16-character GST limit applies ([check with your adviser](COMPLIANCE_RESEARCH.md#6-open-items-for-professional-review)). |
| F6 | One `tax` figure. No CGST, SGST, IGST, HSN, SAC or place of supply. | `types/index.ts`, `Invoice` | Documents are not compliant GST invoices. |
| F7 | The demo tax list still offers GST 12%. | `seed.ts:503` | That slab was largely withdrawn on 22 September 2025. |
| F8 | `rentalRate` is the price charged to store customers **and** the cost booked as an expense when stock is dispatched to an event. | `ops.ts:162`, `store-snapshot.ts` | Own stock sent to an event creates a false rental expense. |
| F9 | A vendor bill number can be entered twice. | `vendors.ts:195`, `recordBill` | Duplicate payment risk. |
| F24 | Event revenue and profit use totals that include GST. | `calculations/finance.ts`, `eventFinancials` | GST collected for the government is shown as income, so profit is overstated. |

### Stock

| ID | Finding | Where | Effect |
|---|---|---|---|
| F10 | Availability adds up every booking that touches the period, instead of taking the busiest day. The comment on `freeInPeriod` describes the busiest-day rule; the code doesn't follow it. | `calculations/inventory.ts`, `rentals.ts` | Two back-to-back bookings are counted as simultaneous, so real bookings are refused. |
| F11 | Changing an event's dates does not move its stock allocations. | `events.ts:145`, `updateEvent` | Stock is held for the wrong days and can be double-booked. |
| F12 | Releasing an allocation deletes it without a movement. | `ops.ts:199` | History is lost. |
| F13 | Stock adjustments stop at zero without an error and write no audit entry. | `ops.ts:118` | Shortages disappear silently. |
| F14 | Rental store bookings go out and come back whole. No partial return, damage, loss or invoice. | `rentals.ts:98` | Rental income and losses are not captured. |

### Control and access

| ID | Finding | Where | Effect |
|---|---|---|---|
| F15 | **Fixed 2 January 2027.** Nobody can change their own role, or act on an account or role with more access than theirs. Before: Anyone with `staff.manage` can assign any role, including Administrator, to themselves, or reset an administrator's password. Managers hold this permission. | `permissions.ts`, `staffChangeBlocked` | None now, in the demo. |
| F16 | Quotation, agreement, bill and expense statuses can be set to any value; only some targets are checked. | `setQuoteStatus`, `setAgreementStatus`, `setBillStatus`, `setExpenseStatus` | Steps can be skipped or reversed, for example Paid back to Pending. |
| F17 | Only incentives stop a person approving their own entry. | `crm2.ts:66` | Quotes, bills and expenses have no maker-checker. |
| F18 | The Documents screen has no permission check. | `documents/page.tsx`, `permissions.ts` | A Viewer without `finance.read` can open invoices and settlements. |
| F19 | `/procurement` is missing from `ROUTE_PERMISSIONS`. | `permissions.ts` | The screen has no guard. All five default roles may read vendors, so only custom roles are affected. |
| F20 | The demo button that simulates a client approval or vendor reply has no permission check. | `ops.ts:284` | Must not exist in production. |
| F21 | Closing an event does not re-run the closure checks. | `events.ts:238` | The checks are advice shown on screen only. |
| F25 | Converting a quotation confirms the event without the venue-clash check that a manual status change makes. | `sales.ts:143`, `convertToBooking` | Two confirmed events can share a venue and date. |
| F22 | Notifications belong to the company, with one shared read flag. | `types/index.ts`, `AppNotification` | One person reading an alert hides it from everyone. |
| F23 | The audit log keeps 400 entries, has no before and after values, and several edits write nothing. | `core.ts:23` | Not an audit trail. |

## 8. Gaps against the requirements

| Requirement area | State today |
|---|---|
| Multi-tenancy, subscriptions, module switches | Missing |
| Authentication, authorisation | Browser simulation |
| Branches, warehouses, locations | Missing. Each item has one total and a text location. |
| 30 masters | 8 exist (customer, vendor, venue, department, event type, price list, service catalogue, numbering). Partial: item, employee, tax rate, UOM, payment mode, designation, commission rules. Missing: the other 15. |
| Customers | One address, no credit limit or terms |
| Quotations | Strong. Missing: optional items, packages, multiple named templates, duplicate, real sending |
| Invoicing | Missing: debit note, receipt and refund vouchers as distinct statutory documents, bill-to and ship-to, multiple GSTINs |
| Inventory | Missing: GRN, transfers, valuation, batch and serial, ageing |
| Logistics, vehicles, drivers, goods in transit | Missing |
| Consumables | Missing as a separate flow |
| Production | Missing |
| Procurement | Vendor agreements act as the order. Missing: requisition, RFQ, GRN, returns, debit notes |
| Accounting | Missing: accounts, journals, periods, reconciliation. Ledgers are computed from documents. |
| GST engine, e-invoice, e-way bill | Missing |
| TDS | Missing |
| HRMS, payroll | Attendance only |
| Incentives | Accrue on booking. The requirement is to avoid paying on unpaid or cancelled business. |
| Payment gateways, WhatsApp, email | Missing. The UI says sending is simulated. |
| Reports | 24 reports, 17 registers, 5 ledgers. See the [40-report map](BUSINESS_LOGIC_DOCUMENTATION.md#16-reports). |
| Import and export | CSV export, guest paste-import, whole-workspace JSON backup |

## 9. Dependencies

- No unused runtime dependency was identified, but this was not checked with a tool.
- `npm audit --omit=dev` last reported no production vulnerabilities; four moderate `terser` findings remained in build tooling.
- The root `tsconfig.json` includes `**/*.ts` and ESLint covers the whole folder. **Both must exclude `backend/`** when it is created, or the frontend build will try to compile the server.

## 10. What to reuse

| Asset | Use in the backend |
|---|---|
| `src/types/index.ts` | Starting point for API types. Not the database shape. |
| `src/lib/calculations/*` | Port with its tests, after correcting F1 to F10 and F24 |
| `src/lib/validation/schemas.ts`, `src/lib/share.ts` | Starting point for request schemas. Same Zod major version. |
| `src/services/*` | The list of operations the API must offer |
| `src/lib/documents/builders.ts` | Document content. Rendering moves to a server job for issued documents. |
| `e2e/*.spec.ts` | Regression suite for the integration phase |
