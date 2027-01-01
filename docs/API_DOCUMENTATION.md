# API documentation

The contract for the Evently REST API, version 1.

**Status: 48 endpoints are built and tested locally**: sections 2, 3, 17 and the files in section 14, except rows marked *not built*. Everything else is a plan. No screen calls the API yet.

Exact request and response schemas are generated as OpenAPI. Outside production they are served at `/api/v1/openapi.json`, and `npm run openapi` writes them to a file. If this page and that document disagree, the generated one is right and this page needs fixing.

Base path: `/api/v1`. All paths below are relative to it.

## 1. Conventions

### Headers

| Header | When |
|---|---|
| `Authorization: Bearer <token>` | Every endpoint except `/auth/*` sign-in routes, `/public/*`, `/webhooks/*` |
| `X-Tenant-Id` | Only if the user belongs to several companies. Checked against membership. |
| `Idempotency-Key` | **Required** where marked 🔑. Any unique value, one per user action. |
| `If-Match` | The `version` you last read. Required on `PATCH`, and on `PUT` for settings and role permissions. Settings never saved have version 0. |
| `X-Requested-With: evently` | On refresh and logout, which also check `Origin` |
| `X-Correlation-Id` | Optional. Always returned. |

### Success

```json
{
  "data": { "id": "6f0c…", "ref": "INV/2026-27/0012", "version": 1 },
  "meta": { "page": 1, "pageSize": 25, "total": 132, "totalPages": 6 },
  "correlationId": "c1f3…"
}
```

`meta` appears on lists only. `warnings` may appear beside `data`, for example for a coordinator clash.

### Error

```json
{
  "error": {
    "code": "INSUFFICIENT_STOCK",
    "message": "Only 40 chairs are free from 1 to 10 March.",
    "details": [{ "path": "lines.0.qty", "message": "Reduce to 40 or fewer", "meta": { "available": "40" } }]
  },
  "correlationId": "c1f3…"
}
```

`message` can be shown to a user. `code` is for programs and never changes meaning.

| Status | Codes |
|---|---|
| 400 | `BAD_REQUEST`, `IDEMPOTENCY_KEY_REQUIRED`, `VERSION_REQUIRED`, `TENANT_REQUIRED` |
| 401 | `UNAUTHENTICATED`, `INVALID_CREDENTIALS`, `INVALID_SIGNATURE` |
| 403 | `FORBIDDEN`, `MODULE_DISABLED`, `SELF_APPROVAL`, `SUBSCRIPTION_INACTIVE`, `PLAN_LIMIT_REACHED`, `SECOND_FACTOR_REQUIRED` |
| 404 | `NOT_FOUND`, also used for another tenant's records |
| 409 | `VERSION_CONFLICT`, `INVALID_TRANSITION`, `INSUFFICIENT_STOCK`, `DUPLICATE`, `IN_USE`, `IDEMPOTENCY_MISMATCH`, `DEPENDENCY_MISSING` |
| 413, 415 | `TOO_LARGE`, `UNSUPPORTED_TYPE` |
| 422 | `VALIDATION_FAILED`, `PERIOD_LOCKED`, `MAPPING_MISSING`, `ALLOCATION_EXCEEDED`, `CREDIT_LIMIT`, `SERIES_FULL` |
| 429 | `RATE_LIMITED`, with `Retry-After` |
| 500, 503 | `INTERNAL`, `UNAVAILABLE` |

Any endpoint can return 401, 403, 404, 422, 429 and 500. The tables below list only other important rules.

### Lists

`GET /customers?search=sharma&filter[type]=business&filter[isActive]=true&sort=-createdAt&page=1&pageSize=25`

- `pageSize` defaults to 25, maximum 100.
- Only documented fields can be sorted or filtered; others return 422.
- Dates: `filter[date][from]` and `filter[date][to]`.
- Movements, journals and audit use `cursor` instead of `page`.

### Types

Money is an integer in paise, in fields ending `Paise`. Quantities are decimal strings. Dates are `YYYY-MM-DD`; moments are ISO 8601 UTC.

### Idempotency

The first result is stored for 24 hours and returned again for the same key. The same key with a different body returns `409 IDEMPOTENCY_MISMATCH`.

### Changes to the contract

Adding optional fields is allowed. Removing or changing one needs a new version, or a notice in [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md) before any outside client exists.

## 2. Sign-in and profile

| Method | Path | Permission | Notes |
|---|---|---|---|
| POST | `/auth/login` | Public | Sets the refresh cookie |
| POST | `/auth/refresh` | Cookie | Rotates the refresh token |
| POST | `/auth/logout` | Cookie | Revokes this session |
| POST | `/auth/password/forgot` | Public | Always 202, whether or not the account exists |
| POST | `/auth/password/reset` | Email token | Ends every session |
| POST | `/auth/password/change` | Signed in | Needs the current password |
| POST | `/auth/email/verify` | Email token | *Not built.* The invitation link already proves the address. |
| POST | `/auth/invitations/accept` | Invitation token | Sets a password and joins the company. Someone who already has an account gives their current password. |
| GET | `/me` | Signed in | Profile, companies, role, permissions, old permission codes, active modules |
| GET, PUT | `/me/preferences` | Signed in | Dashboard layout, columns, theme |
| GET | `/me/sessions` | Signed in | |
| DELETE | `/me/sessions/:id` | Signed in | |

```http
POST /api/v1/auth/login
{ "email": "priya@example.com", "password": "…", "remember": true }

200
{ "data": { "accessToken": "eyJ…", "expiresIn": 900 } }
```

Errors: `401 INVALID_CREDENTIALS`, same for a wrong email or password; `429` after repeated failures.

## 3. Company, staff and roles

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET, PATCH | `/tenant/profile` | `settings.view`, `settings.manage_settings` | |
| GET, PUT | `/tenant/settings/:group` | same | **Built: `workflow`.** Each other group comes with its phase: `general`, `sales`, `inventory`, `rental`, `store`, `attendance`, `security`, `reminders`, `notifications`, `accounting`, `tax`, `payroll`, `incentives` |
| GET | `/tenant/modules` | `settings.view` | With what each needs and whether the plan includes it |
| POST | `/tenant/modules/:key/enable`, `/tenant/modules/:key/disable` | `modules.manage_settings` | Needs a `reason`. Disable returns `409 IN_USE` with the modules that need it; enable returns `409 DEPENDENCY_MISSING`. |
| GET | `/tenant/subscription`, `/tenant/usage` | `subscription.view` | |
| GET | `/staff`, `/staff/:id` | `staff.view` | |
| GET | `/staff/invitations` | `staff.view` | Open ones |
| POST | `/staff/invitations/:id/revoke` | `staff.create` | |
| POST | `/staff/invitations` | `staff.create` | Checks the plan's user limit and [role rank](SECURITY_DOCUMENTATION.md#5-preventing-escalation) |
| PATCH | `/staff/:id` | `staff.edit` | Changes the role. Never your own. |
| POST | `/staff/:id/activate`, `/staff/:id/deactivate`, `/staff/:id/unlock`, `/staff/:id/reset-password` | `staff.edit` | Target must rank below you. Reset emails the person a link. |
| GET, POST | `/roles` | `roles.view`, `roles.create` | |
| GET, PATCH, DELETE | `/roles/:id` | `roles.view`, `roles.edit`, `roles.delete` | System roles can't be deleted; roles in use return `IN_USE` |
| PUT | `/roles/:id/permissions` | `roles.edit` | Only permissions you hold |
| GET | `/audit-logs` | `audit_logs.view` | Read only, cursor paging |

## 4. Masters

One contract for every master. `:type` is one of:

`branches`, `warehouses`, `inventory-locations`, `employees`, `hsn-sac`, `tax-rates`, `tax-treatments`, `uoms`, `item-categories`, `brands`, `price-lists`, `accounts`, `ledger-mappings`, `bank-cash-accounts`, `transporters`, `vehicles`, `drivers`, `expense-categories`, `commission-rules`, `payment-terms`, `reason-codes`, `event-types`, `event-statuses`, `venues`, `services`, `number-series`, `payment-modes`, `departments`, `designations`, `cost-centres`, `vendor-categories`

Customers, vendors and items use the same pattern at `/customers`, `/vendors` and `/items`.

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/masters/:type` | `masters.view` | Search, filter, sort, page |
| GET | `/masters/:type/:id` | `masters.view` | |
| POST | `/masters/:type` | `masters.create` | `409 DUPLICATE` on an exact match; `warnings` on a likely one |
| PATCH | `/masters/:type/:id` | `masters.edit` | |
| POST | `/masters/:type/:id/activate`, `/masters/:type/:id/deactivate` | `masters.edit` | |
| DELETE | `/masters/:type/:id` | `masters.delete` | Only if never used, otherwise `IN_USE` |
| GET | `/masters/:type/:id/history` | `masters.view` | From the audit log |
| POST | `/masters/:type/bulk` | per action | Result for each row |

Accounts, tax, number series and bank accounts also need `accounting.manage_settings`.

## 5. Customers, leads and meetings

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET, POST | `/customers` | `customers.view`, `customers.create` | GSTIN format and state checked |
| GET, PATCH | `/customers/:id` | `customers.view`, `customers.edit` | |
| POST | `/customers/:id/activate`, `/customers/:id/deactivate` | `customers.edit` | |
| PUT | `/customers/:id/addresses`, `/customers/:id/contacts` | `customers.edit` | Issued documents keep their own copy |
| GET | `/customers/:id/ledger` | `view_financial` | Opening, entries, closing |
| GET, POST | `/communications` | `customers.view`, `customers.edit` | |
| GET, POST | `/leads` | `leads.view`, `leads.create` | |
| GET, PATCH | `/leads/:id` | `leads.view`, `leads.edit` | |
| POST | `/leads/:id/stage` | `leads.edit` | Lost needs a reason |
| POST | `/leads/:id/convert` | `leads.edit`, `customers.create` | Repeating returns the same customer |
| GET, POST | `/meetings` | `meetings.view`, `meetings.create` | Clashes returned as `warnings` |
| PATCH | `/meetings/:id` | `meetings.edit` | |
| POST | `/meetings/:id/complete`, `/meetings/:id/minutes` | `meetings.edit` | Minutes create tasks for agreed actions |

## 6. Events and tasks

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET, POST | `/events` | `events.view`, `events.create` | Event Managers see assigned events |
| GET, PATCH | `/events/:id` | `events.view`, `events.edit` | A date change re-checks stock |
| POST | `/events/:id/status` | `events.edit` | `INVALID_TRANSITION` if the workflow doesn't allow it |
| GET | `/events/:id/financials` | `view_financial` | |
| GET | `/events/:id/ledger` | `view_financial` | |
| GET | `/events/:id/closure-checks` | `events.view` | |
| POST | `/events/:id/close`, `/events/:id/reopen` | `events.approve` | Reason needed to override or reopen |
| PUT | `/events/:id/functions`, `/events/:id/milestones`, `/events/:id/department-plans`, `/events/:id/crew`, `/events/:id/run-of-show` | `events.edit` | Replaces the list |
| GET, POST | `/events/:id/guests` | `events.view`, `events.edit` | |
| PATCH, DELETE | `/events/:id/guests/:guestId` | `events.edit` | |
| POST | `/events/:id/feedback-link` | `events.edit` | Completed events only |
| GET | `/feedback` | `events.view` | |
| GET | `/calendar` | `events.view` | Events, tasks, meetings, trips for a period |
| GET, POST | `/tasks` | `tasks.view`, `tasks.create` | |
| PATCH | `/tasks/:id` | `tasks.edit` | |
| POST | `/tasks/:id/status` | `tasks.edit` | Refused while a dependency is open |
| POST | `/tasks/:id/comments` | `tasks.edit` | |
| PUT | `/tasks/:id/checklist` | `tasks.edit` | |

## 7. Quotations and orders

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET, POST | `/quotations` | `quotations.view`, `quotations.create` | |
| GET, PATCH | `/quotations/:id` | `quotations.view`, `quotations.edit` | Draft only; resets approval |
| POST | `/quotations/:id/duplicate` | `quotations.create` | |
| POST | `/quotations/:id/submit` | `quotations.edit` | Needs at least one line |
| POST | `/quotations/:id/approve`, `/quotations/:id/reject` | `quotations.approve` | Not your own |
| POST | `/quotations/:id/send` | `quotations.edit` | Approved only. Freezes the version. |
| POST, DELETE | `/quotations/:id/share` | `quotations.edit` | Create or revoke the link |
| POST | `/quotations/:id/decision` | `quotations.edit` | Records an answer given by phone or email |
| POST | `/quotations/:id/revise` | `quotations.edit` | Reason required |
| POST | `/quotations/:id/import-vendor-lines` | `quotations.edit` | Adds markup; vendor cost stays hidden |
| POST 🔑 | `/quotations/:id/convert` | `sales_orders.create` | Accepted only; milestones total 100% |
| GET | `/pricing/resolve` | `quotations.view` | Price for a customer and item, and why |
| GET | `/sales-orders`, `/sales-orders/:id` | `sales_orders.view` | |
| PUT | `/sales-orders/:id/milestones` | `sales_orders.edit` | Billed milestones can't change |

## 8. Billing

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET, POST 🔑 | `/advance-requests` | `invoices.view`, `invoices.create` | Proforma. Not an invoice. |
| GET, POST 🔑 | `/invoices` | `invoices.view`, `invoices.create` | Creates a draft with no number |
| GET, PATCH | `/invoices/:id` | `invoices.view`, `invoices.edit` | Draft only |
| POST | `/invoices/preview-tax` | `invoices.view` | Tax lines and the rule used; saves nothing |
| POST 🔑 | `/invoices/:id/issue` | `invoices.approve` | Takes a number, posts the journal, queues the PDF |
| POST 🔑 | `/invoices/:id/cancel` | `invoices.cancel` | Unpaid, open period, reason |
| POST 🔑 | `/credit-notes`, `/debit-notes` | `invoices.approve` | Linked to an invoice; total is capped |
| GET | `/credit-notes`, `/debit-notes` | `invoices.view` | |
| GET, POST 🔑 | `/receipts` | `receipts.view`, `receipts.create` | `kind`: `advance` or `against_invoice` |
| POST 🔑 | `/receipts/:id/allocate` | `receipts.edit` | `ALLOCATION_EXCEEDED` if over |
| POST 🔑 | `/receipts/:id/reverse` | `receipts.cancel` | For example a bounced cheque |
| POST 🔑 | `/refunds` | `refunds.create` | Up to the unused amount; needs approval |

Issue an invoice:

```http
POST /api/v1/invoices/6f0c…/issue
Idempotency-Key: 0b7e…
{ "issueDate": "2027-03-12", "allocateReceiptIds": ["a91d…"] }

200
{ "data": {
  "id": "6f0c…", "ref": "INV/2026-27/0012", "status": "issued",
  "placeOfSupply": { "stateCode": "08", "stateName": "Rajasthan" },
  "taxablePaise": 10000000, "taxPaise": 1800000, "totalPaise": 11800000,
  "taxLines": [{ "component": "IGST", "ratePercent": "18", "amountPaise": 1800000 }],
  "allocatedPaise": 3540000, "balancePaise": 8260000,
  "documentStatus": "rendering", "einvoiceStatus": "not_applicable" } }
```

Errors: `409 INVALID_TRANSITION` if already issued, `422 PERIOD_LOCKED`, `422 MAPPING_MISSING`, `422 CREDIT_LIMIT`.

## 9. Vendors and purchasing

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET, POST | `/vendors` | `vendors.view`, `vendors.create` | |
| GET, PATCH | `/vendors/:id` | `vendors.view`, `vendors.edit` | Bank details need `vendors.view_financial` |
| PUT | `/vendors/:id/catalogue`, `/vendors/:id/bank-accounts` | `vendors.edit` | Bank changes need a second approval |
| POST | `/vendors/:id/feedback` | `vendors.edit` | |
| GET | `/vendors/:id/ledger` | `view_financial` | |
| GET | `/vendors/:id/price-history` | `vendors.view` | |
| GET, POST | `/purchase-requisitions` | `requisitions.view`, `requisitions.create` | |
| POST | `/purchase-requisitions/:id/approve` | `requisitions.approve` | |
| GET, POST | `/vendor-quotes` | `purchase_orders.view`, `purchase_orders.create` | |
| GET, POST | `/purchase-orders` | `purchase_orders.view`, `purchase_orders.create` | `kind`: `goods` or `service` |
| GET, PATCH | `/purchase-orders/:id` | `purchase_orders.view`, `purchase_orders.edit` | |
| POST | `/purchase-orders/:id/send`, `/purchase-orders/:id/confirm`, `/purchase-orders/:id/revise` | `purchase_orders.edit` | Confirm needs agreed rates and saves a snapshot |
| POST | `/purchase-orders/:id/approve` | `purchase_orders.approve` | Not your own |
| POST 🔑 | `/purchase-orders/:id/issue` | `purchase_orders.edit` | Takes a number |
| POST | `/purchase-orders/:id/cancel` | `purchase_orders.cancel` | |
| GET, POST 🔑 | `/goods-receipts` | `stock.view`, `stock.create` | To a warehouse or a venue |
| GET, POST 🔑 | `/purchase-invoices` | `purchase_invoices.view`, `purchase_invoices.create` | `DUPLICATE` on the same vendor number; shows TDS |
| POST 🔑 | `/purchase-invoices/:id/approve` | `purchase_invoices.approve` | Posts the journal and TDS |
| POST | `/purchase-invoices/:id/dispute`, `/purchase-invoices/:id/cancel` | `purchase_invoices.edit`, `purchase_invoices.cancel` | |
| GET, POST 🔑 | `/purchase-returns`, `/vendor-debit-notes` | `purchase_invoices.view`, `purchase_invoices.create` | |
| GET, POST 🔑 | `/vendor-payments` | `vendor_payments.view`, `vendor_payments.create` | Records a payment; moves no money |

## 10. Inventory and rental

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET, POST | `/items` | `items.view`, `items.create` | |
| GET, PATCH | `/items/:id` | `items.view`, `items.edit` | Quantity can't be edited here |
| GET | `/items/:id/ledger` | `stock.view` | |
| GET | `/stock/balances` | `stock.view` | By item, warehouse, status |
| GET | `/stock/movements` | `stock.view` | Cursor paging |
| GET | `/stock/availability` | `stock.view` | `itemIds`, `from`, `to`, `warehouseId` |
| POST 🔑 | `/stock/opening` | `stock.approve` | Once per item and location |
| POST 🔑 | `/stock/adjustments` | `stock.edit` | Reason required; approval above a limit |
| GET, POST 🔑 | `/stock/transfers` | `stock.view`, `stock.create` | |
| POST 🔑 | `/stock/transfers/:id/receive` | `stock.edit` | |
| GET, POST | `/stock/counts` | `stock.view`, `stock.create` | |
| POST 🔑 | `/stock/counts/:id/post` | `stock.approve` | |
| GET, POST 🔑 | `/reservations` | `stock.view`, `stock.create` | `INSUFFICIENT_STOCK` with the free quantity |
| PATCH | `/reservations/:id` | `stock.edit` | |
| POST | `/reservations/:id/release` | `stock.edit` | |
| PUT | `/events/:id/consumable-plan` | `stock.edit` | |
| POST 🔑 | `/events/:id/consumable-usage` | `stock.edit` | Used, wasted, returned |
| GET, POST | `/rental-orders` | `rental.view`, `rental.create` | |
| POST | `/rental-orders/:id/confirm`, `/rental-orders/:id/decline`, `/rental-orders/:id/cancel` | `rental.edit` | Confirm reserves stock |
| POST 🔑 | `/rental-orders/:id/settle` | `rental.approve` | Invoice, penalties, deposit |
| POST | `/rental-store/token` | `rental.manage_settings` | Replaces the store link |

```http
POST /api/v1/reservations
Idempotency-Key: 77aa…
{ "eventId": "…", "itemId": "…", "warehouseId": "…", "qty": "40",
  "fromDate": "2027-03-01", "toDate": "2027-03-10", "allowPartial": false }
```

## 11. Logistics

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET, POST 🔑 | `/dispatches` | `dispatch.view`, `dispatch.create` | `mode`: `customer_pickup` or `company_vehicle` |
| GET | `/dispatches/:id`, `/dispatches/:id/loading-list` | `dispatch.view` | |
| POST 🔑 | `/dispatches/:id/confirm` | `dispatch.edit` | Stock leaves the warehouse |
| POST 🔑 | `/dispatches/:id/acknowledge` | `dispatch.edit` | Receiver, signature, vehicle |
| GET, POST 🔑 | `/returns` | `dispatch.view`, `dispatch.create` | Reusable + damaged + missing + consumed must match |
| POST | `/damage-assessments` | `dispatch.edit` | Basis and amount |
| POST 🔑 | `/damage-assessments/:id/approve` | `dispatch.approve` | Ready to bill |
| GET, POST | `/trips` | `trips.view`, `trips.create` | Expired papers or a clash are refused |
| PATCH | `/trips/:id` | `trips.edit` | |
| POST 🔑 | `/trips/:id/close` | `trips.approve` | Only when reconciled |
| GET, POST | `/vehicles/:id/expenses`, `/vehicles/:id/maintenance` | `vehicles.view`, `vehicles.edit` | |
| GET | `/driver/trips`, `/driver/trips/:id` | Driver | Own trips only; no prices |
| POST 🔑 | `/driver/trips/:id/events` | Driver | `loaded`, `arrived`, `delivered`, `return_loaded`, `damage`, `completed` |
| GET, POST 🔑 | `/delivery-challans` | `dispatch.view`, `dispatch.create` | |
| POST 🔑 | `/delivery-challans/:id/issue` | `dispatch.approve` | |

## 12. Accounting, GST and TDS

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/accounts/:id/ledger` | `accounting.view` | |
| GET, POST 🔑 | `/journals` | `accounting.view`, `accounting.create` | Manual journals start as drafts |
| POST 🔑 | `/journals/:id/approve`, `/journals/:id/reverse` | `accounting.approve` | Not your own |
| GET | `/accounting/trial-balance` | `accounting.view` | |
| GET, POST | `/accounting/periods` | `accounting.view`, `accounting.manage_settings` | Open, soft-close, lock |
| GET, POST | `/expenses` | `expenses.view`, `expenses.create` | |
| PATCH | `/expenses/:id` | `expenses.edit` | Before approval |
| POST 🔑 | `/expenses/:id/approve`, `/expenses/:id/reject`, `/expenses/:id/pay` | `expenses.approve`, `expenses.reject`, `vendor_payments.create` | |
| GET, POST 🔑 | `/petty-cash/entries` | `petty_cash.view`, `petty_cash.create` | |
| POST 🔑 | `/petty-cash/:accountId/close-day` | `petty_cash.approve` | Counted against expected |
| POST | `/bank/statements` | `accounting.create` | Import |
| GET | `/bank/matches` | `accounting.view` | Suggestions |
| POST 🔑 | `/bank/matches/confirm` | `accounting.edit` | |
| GET, POST | `/tax/gst-registrations` | `tax.view`, `tax.manage_settings` | |
| GET | `/tax/rules` | `tax.view` | With dates and sources |
| POST | `/tax/rules/evaluate` | `tax.view` | Explains a result |
| GET, POST | `/tds/certificates` | `tax.view`, `tax.edit` | Lower or nil |
| GET | `/tds/transactions` | `tax.view` | The register |
| POST 🔑 | `/tds/adjustments`, `/tds/payments` | `tax.approve` | |
| POST 🔑 | `/invoices/:id/einvoice`, `/invoices/:id/einvoice/cancel` | `einvoice.create`, `einvoice.cancel` | Answer is 202 |
| POST 🔑 | `/eway-bills` | `eway_bills.create` | From an invoice or challan |
| GET | `/eway-bills/:id` | `eway_bills.view` | |
| POST 🔑 | `/eway-bills/:id/vehicle`, `/eway-bills/:id/extend`, `/eway-bills/:id/cancel` | `eway_bills.edit`, `eway_bills.cancel` | |

## 13. Production, people and incentives

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET, POST | `/production/boms` | `production.view`, `production.edit` | |
| GET, POST | `/production/orders` | `production.view`, `production.create` | |
| POST 🔑 | `/production/orders/:id/release`, `/production/orders/:id/issue-materials`, `/production/orders/:id/receive`, `/production/orders/:id/close` | `production.edit`, `production.approve` | |
| GET | `/attendance` | `attendance.view` | Own records without the permission |
| POST 🔑 | `/attendance/check-in`, `/attendance/check-out` | Signed in | Time and distance set by the server |
| POST | `/attendance/regularise` | `attendance.edit` | Reason required |
| GET, POST | `/leave-requests` | Signed in | |
| POST | `/leave-requests/:id/approve`, `/leave-requests/:id/reject` | `leave.approve` | |
| GET, POST | `/payroll/runs` | `payroll.view`, `payroll.create` | |
| POST 🔑 | `/payroll/runs/:id/calculate`, `/payroll/runs/:id/approve`, `/payroll/runs/:id/pay` | `payroll.edit`, `payroll.approve` | |
| GET | `/payroll/payslips/:id` | Own, or `payroll.view` | |
| GET, POST | `/incentives` | `incentives.view`, `incentives.create` | Own entries without the permission |
| POST 🔑 | `/incentives/:id/approve`, `/incentives/:id/reject`, `/incentives/:id/pay`, `/incentives/:id/reverse` | `incentives.approve` | Never your own |

## 14. Files, documents, messages and integrations

| Method | Path | Permission | Notes |
|---|---|---|---|
| POST | `/files` | Edit on the owner record | Returns a short-lived upload link |
| POST | `/files/:id/complete` | same | Starts content checks |
| GET | `/files/:id/url` | View on the owner record | Short-lived download link |
| GET | `/documents`, `/documents/:id` | View on the source record | Fixes F18 |
| POST | `/documents` | `print` on the source record | Queues a PDF |
| GET, POST | `/document-templates` | `settings.view`, `settings.manage_settings` | Several per kind |
| PUT | `/document-templates/:id` | `settings.manage_settings` | Issued documents don't change |
| GET | `/notifications` | Signed in | Your own |
| POST | `/notifications/read`, `/notifications/dismiss` | Signed in | |
| GET, POST 🔑 | `/messages` | `messages.view`, `messages.create` | Email or WhatsApp |
| GET, POST | `/message-templates` | `settings.view`, `settings.manage_settings` | |
| GET, PUT | `/integrations/:provider` | `integrations.manage_settings` | Secrets never returned |
| POST | `/integrations/:provider/test` | `integrations.manage_settings` | |
| GET, POST 🔑 | `/payment-links` | `payment_links.view`, `payment_links.create` | |
| POST | `/payment-links/:id/cancel` | `payment_links.cancel` | |
| POST | `/webhooks/payments/:provider`, `/webhooks/whatsapp/:provider` | Signature | [Steps](SECURITY_DOCUMENTATION.md#10-payments-and-webhooks) |

## 15. Reports, import, export and backup

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/reports` | `reports.view` | Those the user may open |
| GET | `/reports/dashboard` | `reports.view` | Money only with `view_financial` |
| GET | `/reports/:reportId/data` | `reports.view` | Period, branch, event, employee, customer, vendor, item, warehouse, status, grouping |
| POST | `/exports` | `<resource>.export` | 202 and a job |
| GET | `/exports/:id` | Requester | Download link when ready |
| GET | `/imports/templates/:type` | `<resource>.create` | |
| POST | `/imports` | `<resource>.create` | Upload and map |
| GET | `/imports/:id` | Requester | Preview, errors, result |
| POST 🔑 | `/imports/:id/commit`, `/imports/:id/revert` | `<resource>.create` | |
| GET, POST | `/backups` | `backups.view`, `backups.create` | Tenant export |
| GET | `/backups/:id/url` | `backups.export` | Short-lived link, audited |
| POST 🔑 | `/backups/:id/restore` | Owner | Into a new tenant for review |

## 16. Public links

No sign-in. Strict rate limits. An unknown, expired or revoked token always gives the same `404`.

| Method | Path | Notes |
|---|---|---|
| GET | `/public/quotations/:token` | The shared version only |
| POST 🔑 | `/public/quotations/:token/response` | `accepted`, `rejected`, `changes_requested` |
| GET, POST 🔑 | `/public/feedback/:token` | One response |
| GET | `/public/stores/:token` | Listed items; stock only if the tenant shows it |
| POST 🔑 | `/public/stores/:token/bookings` | Prices sent by the browser are ignored |

## 17. Platform administration

Separate permissions, second factor required, every call audited.

| Method | Path | Notes |
|---|---|---|
| GET, POST | `/platform/tenants` | Creates the company and invites its owner |
| PATCH | `/platform/tenants/:id` | *Not built* |
| POST | `/platform/tenants/:id/suspend`, `/platform/tenants/:id/reactivate` | |
| GET, POST | `/platform/plans` | |
| PUT | `/platform/tenants/:id/subscription` | |
| POST | `/platform/tenants/:id/support-access` | *Not built.* Reason and expiry required. |
| GET, POST | `/platform/tax-rules` | *Not built.* Publish approved rule versions. |

## 18. Health

`GET /health/live` and `GET /health/ready`, outside `/api/v1`. They reveal nothing beyond up or down.
