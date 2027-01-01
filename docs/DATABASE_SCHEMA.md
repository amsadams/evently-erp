# Database schema

The PostgreSQL schema.

**Status: 25 tables are built; the rest is design.** The migrations in `backend/supabase/migrations` are the final word. They have run on PostgreSQL 17, not yet on Supabase.

| Built in Phase 2 | Tables |
|---|---|
| Platform and access | `plans`, `tenants`, `subscriptions`, `tenant_modules`, `tenant_settings`, `profiles`, `memberships`, `invitations`, `roles`, `role_permissions`, `user_preferences`, `user_sessions`, `login_attempts`, `platform_admins` |
| Shared services | `audit_logs`, `platform_audit_logs`, `idempotency_keys`, `outbox_events`, `files`, `number_series` |
| Accounting base | `accounts`, `ledger_mappings`, `accounting_periods`, `journals`, `journal_lines` |

## 1. Conventions

| Topic | Rule |
|---|---|
| Names | `snake_case`, plural tables |
| Primary key | `id uuid default gen_random_uuid()` |
| Tenant | `tenant_id uuid not null` on every tenant table, first column of most indexes |
| Money | `bigint` paise, column ends `_paise`. Never `float`. The driver returns `bigint` as text; parse it in one shared place. |
| Quantity | `numeric(14,3)` |
| Percentage | `numeric(7,4)` |
| Dates | Business dates are `date`; moments are `timestamptz` |
| Statuses | `text` with a `check`, except tenant-configurable ones, which are rows |
| Standard columns | `created_at`, `created_by`, `updated_at`, `updated_by`, and `version int` for edit conflicts |
| Masters | `is_active`. Deactivated, not deleted. |
| Unique codes | `unique (tenant_id, code)` |
| Posted records | Never updated or deleted. Corrected by a new record. |

`*` after a table name below marks it append-only or immutable once posted.

## 2. Tenant isolation

Every tenant table gets the same treatment. This example uses tables that come in Phase 3; the built ones follow the same pattern in the `erp` schema.

```sql
create schema app;

create function app.tenant_id() returns uuid language sql stable
as $$ select nullif(current_setting('app.tenant_id', true), '')::uuid $$;

create table customers (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references tenants(id),
  name       text not null,
  unique (tenant_id, id)                    -- target for composite foreign keys
);

alter table customers enable row level security;
alter table customers force  row level security;

create policy tenant_isolation on customers
  using      (tenant_id = (select app.tenant_id()))
  with check (tenant_id = (select app.tenant_id()));

create table events (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenants(id),
  customer_id uuid not null,
  foreign key (tenant_id, customer_id) references customers (tenant_id, id)
);
```

The API opens a transaction for each request and sets the context with `set_config('app.tenant_id', $1, true)`. The third argument makes it last only for that transaction, so a pooled connection never carries one tenant's context into the next request. With no context set, the function returns null and **no rows are visible**.

Wrapping the function in `(select …)` lets PostgreSQL evaluate it once per query instead of once per row, as [Supabase recommends](https://supabase.com/docs/guides/database/postgres/row-level-security-performance).

| Database role | Used by | RLS |
|---|---|---|
| The owner (`postgres` on Supabase) | Migrations only | Owner |
| `erp_api` | API | Enforced, no `BYPASSRLS` |
| `erp_worker` | Worker | As `erp_api`. Can also see every company's `outbox_events`, and delete idempotency keys older than a day. |
| `erp_platform` | Platform administration | Platform tables, plus adding the first roles, modules and accounts of a new company. Can't read its books or audit log. |
| `anon`, `authenticated` | Supabase defaults | **No access to the `erp` schema** |

`memberships` is the exception: its policy matches `user_id`, because it is read before the tenant is known.

## 3. Platform and access

Branch and warehouse limits, `plan_entitlements`, `usage_counters` and `support_access_grants` below are **not built**. Plans hold their limits and modules in columns, and usage is counted when asked for.

```mermaid
erDiagram
  plans ||--o{ subscriptions : "bought as"
  tenants ||--o{ subscriptions : has
  tenants ||--o{ tenant_modules : enables
  tenants ||--o{ memberships : has
  profiles ||--o{ memberships : holds
  roles ||--o{ memberships : grants
  roles ||--o{ role_permissions : contains
  memberships ||--o{ membership_branches : "limited to"
  memberships ||--o{ membership_warehouses : "limited to"
```

| Table | Key columns and rules |
|---|---|
| `plans`, `plan_entitlements` | Limits for users, branches, storage; modules included |
| `tenants` | `slug` unique, `status` active, suspended, closed |
| `subscriptions` | `plan_id`, `trial_ends_on`, `current_period_end`, `status` trial, active, past_due, cancelled. An ended trial or cancelled plan is read-only. |
| `usage_counters` | `metric`, `period`, `value` |
| `tenant_modules` | `module_key`, `enabled`, `changed_by`, `reason` |
| `tenant_settings` | `group_key`, `value jsonb`. Validated by a Zod schema per group. |
| `profiles` | One per Supabase `auth.users` row |
| `memberships` | `user_id`, `tenant_id`, `role_id`, `employee_id`, `status`, `all_branches`, `all_warehouses` |
| `membership_branches`, `membership_warehouses` | Access limits |
| `invitations` | Hashed token, `expires_at`, `role_id` |
| `user_sessions` | One per sign-in. A token is accepted only while its row is open. |
| `login_attempts` | Hashed email, failures, `locked_until` |
| `roles`, `role_permissions` | `is_system`, `rank`; one row per permission code |
| `user_preferences` | Dashboard layout, columns, theme |
| `platform_admins`, `support_access_grants` | Separate from tenant users |

## 4. Masters

| Table | Requirement master |
|---|---|
| `customers`, `customer_addresses`, `contacts` | 1 Customer. Addresses carry `kind` billing or shipping, `state_code`, `gstin`. |
| `vendors`, `vendor_bank_accounts`, `vendor_catalogue_items`, `vendor_feedback`, `vendor_unavailability` | 2 Vendor. `pan`, `gstin`, `tds_profile_id`. |
| `items`, `item_uom_conversions` | 3 Product. `kind`: consumable, rental, saleable, non_returnable, raw, semi_finished, finished. |
| `branches` | 4 Branch. `gst_registration_id`. |
| `warehouses` | 5 Warehouse. `branch_id`. |
| `employees` | 6 Employee |
| `hsn_sac_codes`, `tax_rates` | 7 HSN and tax. Effective-dated. |
| `uoms` | 8 UOM. Includes the GST unit code. |
| `item_categories` | 9 Product category |
| `brands` | 10 Brand |
| `price_lists`, `price_list_items` | 11 Price list |
| `accounts`, `ledger_mappings` | 12 Chart of accounts |
| `bank_cash_accounts` | 13 Bank and cash |
| `transporters` | 14 Transporter |
| `vehicles`, `vehicle_documents` | 15 Vehicle. Insurance, fitness, pollution expiry. |
| `drivers` | 16 Driver. Licence and expiry. |
| `expense_categories` | 17 Expense category |
| `commission_rules` | 18 Commission rules |
| `payment_terms` | 19 Payment terms |
| `reason_codes` | 20 Reason codes |
| `event_types`, `event_type_templates`, `event_statuses`, `event_status_transitions` | 21 Event type |
| `venues`, `venue_halls` | 22 Venue |
| `services` | 23 Service |
| `tax_treatments` | 24 Tax treatment |
| `number_series` | 25 Document numbering |
| `payment_modes` | 26 Payment mode |
| `inventory_locations` | 27 Inventory location |
| `departments` | 28 Department |
| `designations` | 29 Designation |
| `cost_centres` | 30 Project or cost centre |

Also `vendor_categories`. Duplicate detection uses unique indexes where the rule is exact (GSTIN, code) and a warning where it isn't (similar name, same phone).

## 5. CRM and events

```mermaid
erDiagram
  customers ||--o{ events : books
  leads |o--o| customers : becomes
  events ||--o{ event_functions : contains
  events ||--o{ event_crew : staffs
  events ||--o{ tasks : needs
  events ||--o{ quotations : "priced by"
  events ||--o{ stock_reservations : holds
  events ||--o{ purchase_orders : buys
  events ||--o{ expenses : costs
```

| Table | Notes |
|---|---|
| `leads`, `communications` | `owner_id`, `stage`, `temperature`, `follow_up_at timestamptz` |
| `meetings`, `meeting_attendees`, `meeting_minutes` | Minutes versioned |
| `events` | `ref`, `status_id`, `manager_id`, `branch_id`, `venue_id`, `starts_on`, `ends_on`, `closed_at` |
| `event_functions`, `event_milestones`, `event_department_plans`, `event_crew`, `event_guests`, `event_run_items` | Children of an event |
| `event_feedback` | One response per link |
| `tasks`, `task_dependencies`, `task_checklist_items`, `task_comments` | |
| `share_links` | `token_hash`, `purpose`, `entity_id`, `version`, `expires_at`, `revoked_at`. **Only the hash is stored.** |

## 6. Sales and billing

```mermaid
erDiagram
  quotations ||--|{ quotation_versions : has
  quotation_versions ||--o{ quotation_sections : groups
  quotation_sections ||--o{ quotation_lines : lists
  quotations ||--o| sales_orders : "converts to"
  sales_orders ||--o{ payment_schedules : "billed by"
  advance_requests ||--o{ receipts : "paid by"
  sales_orders ||--o{ invoices : raises
  invoices ||--|{ invoice_lines : has
  invoice_lines ||--o{ invoice_tax_lines : taxed
  invoices ||--o{ credit_notes : "reduced by"
  receipts ||--o{ payment_allocations : "split into"
  invoices ||--o{ payment_allocations : settles
```

| Table | Notes |
|---|---|
| `quotations` | `current_version`, `status`, `valid_until`, `follow_up_at` |
| `quotation_versions`* | Frozen when sent: lines, totals, terms, template |
| `quotation_sections`, `quotation_lines` | `line_kind` item, service, rental, custom, package; `is_optional`, `is_selected`; `parent_line_id` for packages |
| `quotation_approvals`, `quotation_responses` | Who, when, which version |
| `sales_orders`, `payment_schedules` | The agreed commercial terms |
| `advance_requests` | Proforma. Own series. **No tax effect.** |
| `invoices`* | `doc_type` tax_invoice or bill_of_supply; `gst_registration_id`; `place_of_supply`; `bill_to`, `ship_to` as snapshots; `status` draft, issued, cancelled |
| `invoice_lines`*, `invoice_tax_lines`* | One tax line per component with the rule version used |
| `credit_notes`*, `debit_notes`*, and their lines | `original_invoice_id` required |
| `receipts`* | Money in. `kind` advance or against_invoice; receipt voucher number and tax lines where advance tax applies |
| `payment_allocations`* | Receipt, advance, credit note or vendor payment applied to a document. Reversed by a negative row. |
| `refunds`* | Linked to a receipt; refund voucher number |
| `document_templates`, `documents`* | Several templates per kind; issued documents keep snapshot and PDF |

Rules the database enforces:

- `unique (tenant_id, gst_registration_id, doc_type, financial_year, number)`
- A trigger rejects changes to an issued document's amounts, parties, dates and number.
- Allocations are written only with the parent rows locked, so the sum can't exceed what is available.

## 7. Inventory, rental and logistics

```mermaid
erDiagram
  items ||--o{ stock_balances : "held as"
  warehouses ||--o{ stock_balances : stores
  items ||--o{ stock_movements : moves
  stock_reservations ||--o{ dispatch_lines : "fulfilled by"
  dispatches ||--|{ dispatch_lines : contains
  dispatches ||--o{ stock_returns : "come back as"
  trips ||--o{ dispatches : carries
  vehicles ||--o{ trips : makes
  drivers ||--o{ trips : drives
```

| Table | Notes |
|---|---|
| `stock_movements`* | `item_id`, `qty`, `from_location_id`, `from_status`, `to_location_id`, `to_status`, `source_type`, `source_id`, `unit_cost_paise`, `reason_code_id`. **The record of truth.** |
| `stock_balances` | One row per item, location, status and batch. `check (qty >= 0)` unless the tenant allows negative stock. Changed only with a movement. |
| `stock_cost_layers` | For valuation |
| `item_batches`, `item_serials` | Optional tracking |
| `stock_reservations` | `event_id` or `rental_order_id`, `warehouse_id`, `qty`, `from_date`, `to_date`, `release_on`, `status`. A hold, not a movement. |
| `goods_receipts`, `goods_receipt_lines` | GRN, to a warehouse or direct to a venue |
| `stock_transfers`, `stock_transfer_lines` | Two steps, through in-transit |
| `stock_adjustments`, `stock_counts`, `stock_count_lines` | Need a reason and approval |
| `consumable_plans`, `consumable_usage` | Planned, issued, used, wasted, returned |
| `rental_orders`, `rental_order_lines`, `rental_rates` | Includes store requests. `request_id` unique per tenant. |
| `dispatches`, `dispatch_lines` | `mode` customer_pickup or company_vehicle |
| `stock_returns`, `stock_return_lines` | `reusable`, `damaged`, `missing`, `consumed` must equal the quantity returned for |
| `damage_assessments` | Basis, amount, approval, invoice or debit note |
| `item_repairs` | Under repair and back |
| `trips`, `trip_events`*, `trip_expenses` | Driver confirmations, photos, odometer |
| `vehicle_maintenance`, `fuel_logs` | |
| `delivery_challans`*, `delivery_challan_lines`* | Own series |

A location is a warehouse bin, a **venue**, a **vehicle** or a repair bench. That is how goods stay accounted for at every stage.

**Double booking.** Reserving locks the `stock_balances` rows for the item and warehouse, in item order, then checks the busiest day in the period. Serialised items also get an exclusion constraint on serial and date range.

## 8. Purchasing and production

| Table | Notes |
|---|---|
| `purchase_requisitions`, `purchase_requisition_lines` | |
| `vendor_quotes`, `vendor_quote_lines` | Compared per requisition |
| `purchase_orders`, `purchase_order_lines`, `purchase_order_versions`* | `kind` goods or service. Replaces vendor agreements. |
| `purchase_invoices`*, `purchase_invoice_lines`* | `unique (tenant_id, vendor_id, financial_year, vendor_invoice_no)` |
| `purchase_returns`, `vendor_debit_notes`* | |
| `vendor_payments`* | Advance or against an invoice; net, TDS and gross |
| `boms`, `bom_lines` | Versioned |
| `production_orders`, `material_issues`, `production_receipts`, `production_costs` | Labour and overhead on the order |

## 9. Accounting and tax

```mermaid
erDiagram
  accounting_periods ||--o{ journals : contains
  journals ||--|{ journal_lines : has
  accounts ||--o{ journal_lines : "posted to"
  tax_rule_sets ||--|{ tax_rules : versions
  purchase_invoices ||--o{ tds_transactions : triggers
  bank_cash_accounts ||--o{ bank_statement_lines : imports
```

| Table | Notes |
|---|---|
| `accounts`, `ledger_mappings` | Mapping says which account each business event uses |
| `accounting_periods` | `open`, `soft_closed`, `locked` |
| `journals`* | `source_type`, `source_id`, `posting_key`. `unique (tenant_id, posting_key)` makes posting idempotent. `reverses_journal_id`. |
| `journal_lines`* | `debit_paise`, `credit_paise`; exactly one above zero. Optional party, event, branch, cost centre. |
| `expenses`, `expense_allocations`, `recurring_expenses` | |
| `petty_cash_accounts`, `petty_cash_entries`*, `petty_cash_closings`, `employee_advances` | |
| `bank_statement_imports`, `bank_statement_lines`, `reconciliation_matches` | |
| `gst_registrations` | `gstin`, `state_code`, `scheme`, effective dates, e-invoice settings |
| `tax_rule_sets`, `tax_rules` | `effective_from`, `effective_to`, `source_reference`, `approved_by` |
| `tds_sections`, `tds_rates`, `tds_profiles`, `tds_certificates`, `tds_transactions`*, `tds_payments` | Effective-dated |
| `einvoice_requests`, `ewaybills`, `ewaybill_events`* | Request, response, status |

A deferred constraint trigger checks at commit that each journal's debits equal its credits. Posting into a locked period is rejected by the database.

## 10. People

`leave_types`, `leave_requests`, `shifts`, `shift_assignments`, `attendance_records`, `attendance_punches`*, `salary_components`, `salary_structures`, `payroll_runs`, `payslips`*, `payslip_lines`*, `incentive_entries`, `incentive_adjustments`*.

Salary, bank and identity columns are readable only with the payroll permission and never appear in general employee responses.

## 11. Shared services

| Table | Notes |
|---|---|
| `number_series` | `doc_type`, `branch_id` or `gst_registration_id`, `financial_year`, `prefix`, `next_no`. Row locked inside the issuing transaction. |
| `idempotency_keys` | `unique (tenant_id, key)`, request hash, saved response |
| `audit_logs`* | Before, after, IP, correlation ID, reason. `update` and `delete` revoked, and blocked by trigger. |
| `outbox_events` | Written with the business change |
| `files` | Owner entity, checksum, size, scan status |
| `notifications`, `notification_recipients` | Read state per person |
| `message_templates`, `messages`, `message_events`* | Email, WhatsApp, in-app |
| `integration_connections` | Provider and **encrypted** credentials |
| `payment_links`, `payment_attempts`, `webhook_events`* | `unique (provider, provider_event_id)` |
| `import_jobs`, `import_rows`, `export_jobs`, `backup_jobs` | |

## 12. Indexes

- Every foreign key, led by `tenant_id`.
- Lists: `(tenant_id, status, date desc)`.
- `stock_movements (tenant_id, item_id, created_at)`, `stock_reservations (tenant_id, item_id, from_date, to_date)` where active.
- `journal_lines (tenant_id, account_id, journal_date)`, and the same for party and event.
- `outbox_events (created_at)` where unprocessed.
- Trigram indexes on customer, vendor, item and event names for search.

Every other index has to be justified by a real query plan.

## 13. Migrations

SQL files in `backend/supabase/migrations`, forward-only, one concern each. `npm run db:migrate` applies new ones in order, records a checksum, and refuses to run if an applied file was edited. Order: extensions and roles → tenancy and access → shared services → masters → CRM and events → sales → purchasing → inventory and logistics → accounting and tax → people → optional modules.

A test fails the build if any table with `tenant_id` lacks forced RLS, a policy, or a `tenant_id`-led index.

Large changes to live tables: add, backfill in batches, switch, then drop in a later release.

## 14. Loading the demo data

`src/mock-data` becomes a seed script for a **demo tenant** in development and staging only. IDs such as `c1` map to UUIDs. Balances and journals are produced by running the real services, not inserted, so the seed also tests them.
