# Business logic

The rules Evently follows for money, stock, tax and approvals.

**Status.** Sections marked **Today** describe behaviour in the current frontend. Everything else is the rule the backend will implement. Finding numbers (F1 and so on) refer to the [audit](PROJECT_AUDIT.md#7-findings-to-fix-not-copy).

> Accounting entries and tax treatment here are a proposal. Your accountant must approve them before they are built (Phase 5).

## 1. The 18 core rules and where they are enforced

| # | Rule | Enforced by |
|---|---|---|
| 1 | Every confirmed stock movement is traceable | Append-only `stock_movements` with a source document |
| 2 | Financial transactions keep accounting integrity | One transaction per action; balanced-journal trigger |
| 3 | Every invoice belongs to the right tenant and GST registration | Composite foreign keys; registration required to issue |
| 4 | A payment is never allocated beyond its balance | Row locks, then a check in the billing service |
| 5 | Advances are adjusted only through allocation | `payment_allocations`; no direct edits |
| 6 | No dispatch beyond allocatable stock | Locked balance check; separate permission for exceptions |
| 7 | No conflicting rental reservations | Busiest-day check under lock |
| 8 | Consumed material never shows as an expected return | Returns accept rental items only |
| 9 | Damaged items are classified and reconciled | A return can't close until every unit has an outcome |
| 10 | Penalties have an approved basis and a customer or event | `damage_assessments` approval before billing |
| 11 | Credit sales update receivables | Posting rule on issue |
| 12 | Vendor credits update payables | Posting rule on approval |
| 13 | TDS uses configured rules | TDS engine only; no rate in code |
| 14 | Journals balance | Service check and database constraint |
| 15 | Repeated requests don't duplicate | Idempotency keys; unique posting keys |
| 16 | Cancelled records are kept | Status change only |
| 17 | Cross-tenant operations are rejected | RLS and membership |
| 18 | Posted documents change only through adjustments | Immutability triggers; credit, debit and reversal documents |

## 2. Money

- Integer paise everywhere. Rs 1,234.50 is stored as `123450`.
- Round half up, at the line, to one paisa. Totals are sums of rounded lines, never recalculated from percentages.
- A percentage split gives the last part the remainder, so parts always add up. **Today** milestones already work this way.

### Line calculation

```
gross    = qty × rate
discount = gross × discount %
net      = gross − discount
exclusive tax:  taxable = net                     tax = taxable × rate
inclusive tax:  taxable = net × 100 ÷ (100+rate)  tax = net − taxable
```

| 10 units at Rs 1,000, 10% discount, 18% GST | Taxable | Tax | Total |
|---|---|---|---|
| Price excludes tax | 9,000.00 | 1,620.00 | 10,620.00 |
| Price includes tax | 7,627.12 | 1,372.88 | 9,000.00 |

CGST and SGST are each calculated from the taxable value at their own rate, not by halving the total. A document-level discount is spread over lines in proportion to net value **before** tax.

## 3. Customers, leads and events

- A lead becomes a customer once. Converting again returns the same customer.
- **Event status (today's default flow, configurable per tenant):**

```mermaid
stateDiagram-v2
  [*] --> Enquiry
  Enquiry --> Planning
  Enquiry --> Confirmed
  Enquiry --> OnHold
  Enquiry --> Cancelled
  Planning --> Confirmed
  Planning --> OnHold
  Planning --> Cancelled
  Confirmed --> Planning
  Confirmed --> InProgress
  Confirmed --> OnHold
  Confirmed --> Cancelled
  InProgress --> Completed
  InProgress --> Cancelled
  OnHold --> Planning
  OnHold --> Confirmed
  OnHold --> Cancelled
  Cancelled --> Enquiry
```

- An event can't be confirmed while another active event has the same venue on overlapping dates. Coordinator and vendor clashes are warnings. The check also runs when a quotation is converted (F25).
- Confirming an event reserves its planned stock.
- **Changing dates re-checks every reservation.** If stock isn't free on the new dates the change is refused, with a list of what is short (F11).
- Cancelling releases reservations, lists unbilled costs, and sends any advance to refund or credit.
- Closing needs no open receivable, payable, agreement, task, stock or pending expense. An authorised user may override with a reason. The server makes this check itself (F21).

**Profitability (today):** estimated = contract value − committed vendor cost − expenses. Actual = invoiced − approved vendor bills − expenses. The backend adds material consumed, rental cost, trips and labour. Revenue is always **before GST**; today's figures include it (F24).

## 4. Quotations

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> InReview
  InReview --> Draft: edited
  InReview --> ReadyToSend: approved
  ReadyToSend --> Draft: edited
  ReadyToSend --> Sent
  Sent --> Accepted
  Sent --> Rejected
  Sent --> Expired
  Sent --> Draft: revised
  Accepted --> Draft: revised
  Rejected --> Draft: revised
  Expired --> Draft: revised
  Accepted --> Converted
  Converted --> [*]
```

Any move not shown is refused (F16).

- A sent version is frozen. Changes create a new version and need approval again.
- Optional items are shown but left out of the total until selected.
- A package shows one price; its components drive stock and cost.
- A customer's response counts only for the version they saw.
- Converting needs acceptance and milestones that total 100%. It creates a sales order, confirms the event and creates tasks.
- **A quotation is never a tax invoice**, and has its own number series.

## 5. Billing documents

| Document | What it is | Creates tax? | Creates a receivable? |
|---|---|---|---|
| Quotation | An offer | No | No |
| Advance request (proforma) | A request for money | No | No |
| Receipt voucher | Proof of an advance received | Possibly, for services. See [compliance](COMPLIANCE_RESEARCH.md). | No, it is a liability |
| Tax invoice | The statutory sale document | Yes | Yes |
| Bill of supply | For exempt or composition supplies | No tax shown | Yes |
| Credit note | Reduces an issued invoice | Reverses it | Reduces it |
| Debit note | Increases an issued invoice | Adds to it | Increases it |
| Refund voucher | Returns an advance with no supply made | Reverses it | No |

### From booking to settlement

1. Customer accepts. The sales order fixes the payment schedule.
2. An advance request is sent.
3. Money arrives. A receipt is recorded as an **advance**, held as a liability.
4. The final invoice is issued for the full value.
5. Open advances are offered for allocation. The user confirms, or the tenant allows it automatically. **Never assume it:** if the advance was one milestone and this invoice bills another, applying it would hide money the client still owes.
6. Balance = invoice + debit notes − credit notes − allocations.

Example: an invoice of Rs 1,18,000 with an advance of Rs 35,400 allocated leaves Rs 82,600. The app now works this way too, once a person applies the advance (F1).

### Rules

- **Numbers are given on issue**, never to drafts (F4).
- An issued document can't be edited. Cancel it only if it is unpaid, unallocated, in an open period, and its e-invoice can still be cancelled. Otherwise use a credit note.
- Credit notes carry the original line's tax rate (F2). All credit notes together can't exceed the invoice plus its debit notes (F3).
- Bill-to and ship-to are copied onto the document, so later address changes don't alter it.
- **Credit limit:** outstanding + this invoice is compared with the limit. The tenant chooses to warn, require approval or block.
- Invoice status is calculated: unpaid, part paid, paid, overdue. It is never typed in.
- Ageing counts from the due date: not due, 1–30, 31–60, 61–90, over 90 days.

## 6. Inventory

### Stock statuses

Available, Reserved, Picking, Dispatched, In Transit, Received at Venue, Issued / Used, Return in Transit, Returned, Damaged, Missing, Under Repair, Written Off.

**Reserved is a hold, not a place.** Reserved units are still on the shelf. Every other status is a physical position recorded in `stock_balances`.

### Movements

| Event | From | To |
|---|---|---|
| Opening stock, GRN | outside | Available |
| Picking | Available | Picking |
| Dispatch | Picking | Dispatched, then In Transit |
| Arrival | In Transit | Received at Venue |
| Consumed | Received at Venue | Issued / Used |
| Return loaded | Received at Venue | Return in Transit |
| Back at warehouse | Return in Transit | Returned |
| Checked: good | Returned | Available |
| Checked: damaged | Returned | Damaged, then Under Repair or Written Off |
| Not found | any | Missing, then Written Off or Available |
| Transfer | Available at A | In Transit, then Available at B |

Goods that have left are never available at the source. A movement is never edited; a mistake is reversed by an opposite movement.

- **Negative stock** is off by default. If on, it is per tenant and flagged on reports.
- **Releasing a reservation** keeps the record, marked released, with who and when (F12).
- **Adjustments** need a reason code, and approval above a set value. They never stop silently at zero (F13).
- **Valuation:** weighted average or FIFO, set per tenant. Locked after the first posting; a change needs a dated revaluation.

## 7. Availability and reservation

```
free(from, to) = usable stock − highest total held on any single day between from and to
```

Usable stock excludes damaged, missing, under repair and written off.

Example: 100 chairs. Booking A holds 60 from the 1st to the 5th; B holds 60 from the 6th to the 10th. A request covers the 1st to the 10th.

| Rule | Held | Free |
|---|---|---|
| Backend: busiest day | 60 | **40** |
| Today: sum of overlaps | 120 | 0 (F10) |

Tenants may add a turnaround buffer for cleaning. A reservation holds stock from its start date to its **release date**; if goods are late, they stay held until returned.

Two people reserving the last units at once: the first to lock wins, the second gets `409 INSUFFICIENT_STOCK` with the quantity still free.

## 8. Rental

```mermaid
stateDiagram-v2
  [*] --> New
  New --> Confirmed
  New --> Declined
  Confirmed --> Cancelled
  Confirmed --> Out
  Out --> PartlyReturned
  Out --> Returned
  PartlyReturned --> Returned
  Returned --> Settled
  Settled --> [*]
```

- A public store request is **New** and holds no stock. Confirming it checks availability and reserves.
- Charge = quantity × daily rate × days, counting the first and last day (today's rule). Weekly and event rates can be added.
- The **rate charged** and the **cost of hiring in** are separate fields (F8).
- Late return: extra days at the agreed rate.
- Settlement bills rent, late charges and approved penalties, and returns or applies the deposit.

## 9. Logistics

### Workflow A: customer collects

| Step | System action |
|---|---|
| 1–2 | Event confirmed, stock reserved |
| 3 | Collection slot booked |
| 4 | Items picked and issued |
| 5–6 | Receiver's name, signature and vehicle number recorded; delivery challan issued; stock moves to the customer's location |
| 7 | Return date tracked, reminders sent |
| 8–9 | Items counted and classed as reusable, damaged or missing |
| 10 | Stock reconciled |
| 11–12 | Penalty assessed, approved, and added to the final invoice or a debit note |

### Workflow B: company vehicle

| Step | System action |
|---|---|
| 1–2 | Event confirmed, stock reserved |
| 3–4 | Vehicle and driver assigned. Refused if the vehicle's documents or driver's licence have expired, or either is on another trip. |
| 5 | Loading list generated |
| 6–8 | Dispatch recorded, driver confirms quantities, stock goes In Transit. A difference stops the trip until resolved. |
| 9–10 | Arrival and venue receipt recorded |
| 11 | Consumption recorded |
| 12–13 | Return loaded, vehicle back, odometer recorded |
| 14–15 | Items counted; damaged, missing and consumed recorded |
| 16 | Reconciled: **dispatched = reusable + damaged + missing + consumed**. The trip can't close until this holds. |

Drivers see only their own trips, without prices or customer finances. The driver screen should queue actions when offline; the server accepts each once.

Penalty basis: fixed amount, percentage of replacement cost, or repair cost. Normal wear can be set to zero.

## 10. Consumables

Planned → bought (to the warehouse or straight to the venue) → issued → used, wasted or returned unused.

- Issued = used + wasted + returned.
- Cost reaches the event when consumed, not when bought.
- Direct-to-venue goods still get a GRN, at the venue location.
- Conversions are set per item, for example 1 box = 24 pieces. The purchase unit and stock unit may differ.
- Never on a rental return list (rule 8).

## 11. Production

Plan → order → issue raw material → work in progress → receive finished goods → available stock.

- A production order copies the bill of materials at release, so later changes don't affect it.
- Unit cost = (material consumed + labour + overhead − scrap value) ÷ good units.
- Finished goods can be rental items, saleable items or materials for other products.

## 12. Purchasing

Requisition → vendor quotes → order → approval → goods receipt or service acceptance → vendor invoice → payment.

- Today's vendor agreement becomes a **service purchase order** and keeps its versions and price history.
- **Three-way match:** invoice against order and receipt. Within tolerance it can be approved; outside, it is held as disputed. Today over-billing is flagged but can still be approved.
- The same vendor invoice number in the same year is refused (F9).
- Advances are held as an asset and allocated to invoices, like customer advances.
- Returns reduce stock and raise a debit note.
- Vendor bank details: a change needs a second person and pauses payment to that account.

## 13. Accounting

Each business event posts one journal, named by a **posting key** such as `invoice:{id}:issue`. Running it twice posts once.

| Business event | Debit | Credit |
|---|---|---|
| Invoice issued | Customer | Revenue; output GST |
| Advance received | Bank or cash | Customer advances |
| GST due on a service advance | GST on advances | Output GST |
| Advance allocated | Customer advances | Customer |
| Receipt against invoice | Bank or cash | Customer |
| Customer deducts TDS | TDS receivable | Customer |
| Credit note | Revenue; output GST | Customer |
| Goods received | Inventory | Goods received, not invoiced |
| Goods invoice approved | Goods received, not invoiced; input GST | Vendor |
| Service invoice approved | Expense; input GST | Vendor; TDS payable |
| Vendor paid | Vendor | Bank or cash |
| TDS deposited | TDS payable | Bank |
| Consumable used, or stock sold | Direct cost | Inventory |
| Material issued to production | Work in progress | Inventory |
| Finished goods received | Inventory | Work in progress |
| Stock written off | Stock loss | Inventory |
| Expense approved | Expense; input GST where allowed | Payable, petty cash or bank |
| Payroll approved | Salary cost | Salary payable; deductions payable |
| Incentive approved | Incentive cost | Incentive payable |

- Accounts come from `ledger_mappings`. If one is missing, the action fails with a clear message and nothing is saved.
- **Periods:** open, soft-closed (finance manager only), locked. Corrections to a locked period are dated in the open one.
- A journal is corrected by reversal. Manual journals need approval by someone else.
- **Petty cash:** fixed float per account; each expense needs a category and receipt; daily closing compares counted with expected cash and posts any difference with a reason.
- **Bank reconciliation:** suggested matches by amount, date and reference, confirmed by a person. Receipts with no match stay in *unallocated receipts*.

## 14. GST engine

The engine is one service. It takes transaction facts and returns tax lines plus the rule version used. **No other code contains a rate or threshold.** It replaces today's single tax figure (F6) and fixed rate list, which still offers the old 12% slab (F7).

```mermaid
flowchart LR
  F[Facts: supplier GSTIN, customer,<br/>item or service, dates, places] --> T{Treatment?}
  T -- exempt, nil, composition --> B[Bill of supply]
  T -- taxable or zero-rated --> P[Place of supply]
  P --> S{Same state as supplier?}
  S -- yes --> C[CGST + SGST or UTGST]
  S -- no --> I[IGST]
  C --> L[Rate by HSN or SAC and date]
  I --> L
  L --> R[Tax lines, document type,<br/>reverse charge, flags]
```

- Settings are read in order: invoice override (with permission and reason), item or service, GST registration, tenant.
- The rule is chosen by **date**, so reprinting or crediting an old invoice uses the old rate.
- Composition registrations can't issue tax invoices or show GST.
- Results that need a decision, such as a possible mixed supply, are flagged, not guessed.

Statutory facts, sources and confidence levels are in [COMPLIANCE_RESEARCH.md](COMPLIANCE_RESEARCH.md).

## 15. TDS engine

1. Is the tenant required to deduct? Is the vendor marked as subject to TDS? **Not applicable is the default.**
2. Find the nature of payment: from the service, then the vendor.
3. Find the rule for the date of credit or payment, whichever is earlier.
4. Check the single-payment and yearly thresholds, using this vendor's total for the tax year.
5. Apply a valid lower or nil certificate, up to its limit.
6. Without a valid PAN, apply the higher rate.
7. Calculate on the value the rule specifies, normally without GST when GST is shown separately (to be confirmed).
8. Save the facts, rule version and result. Post it with the invoice.

When a yearly threshold is crossed, the tenant's policy decides whether earlier payments are caught up; the calculation is shown before posting. Manual changes need permission and a reason.

## 16. Reports

Every figure has one definition, used on dashboards, reports and exports. Financial reports read posted journals and are checked against the ledger.

"Today" shows what the frontend already offers: **Yes**, **Part** or **No**.

| # | Report | Definition | Today |
|---|---|---|---|
| 1 | Daily sales | Issued invoices less credit notes, by issue date, before GST | Part |
| 2 | Outlet-wise sales | The same, by branch | No |
| 3 | Purchase report | Approved vendor invoices by vendor and item | Part |
| 4 | Purchase register | Each vendor invoice with tax split | Part |
| 5 | Service / sales register | Each invoice with HSN or SAC and tax split | Part |
| 6 | Purchase returns register | Returns with debit notes | No |
| 7 | Sales returns register | Credit notes with the original invoice | Part |
| 8 | Petty cash register | Entries with running balance | Part |
| 9 | Stock register | Opening, in, out, closing by item and warehouse | Part |
| 10 | Incentive register | Each entry and its status | Yes |
| 11 | Vehicle register | Vehicles, documents, expiry, status | No |
| 12 | Stock ageing | Quantity and value by days since receipt | No |
| 13 | GST report | Output, input and net by component and rate | Part |
| 14 | Sales mix | Share of sales by category or service | No |
| 15 | Cash balance | Ledger balance of cash and bank accounts | Part |
| 16 | Employee-wise quotations | Count, value and conversion by owner | Part |
| 17 | Incentives report | Totals by person and period | Yes |
| 18 | Discount report | List price less charged price, with approver | Part |
| 19 | Cash closing | Expected, counted and difference per day | No |
| 20 | Item movement | Movements for one item | Yes |
| 21 | Dead stock | No outward movement for a set number of days | No |
| 22 | Gross profit | Revenue before GST less direct cost at the configured valuation | No |
| 23 | Service-based report | Revenue and cost by service | No |
| 24 | Event profitability | Revenue less all event costs | Yes |
| 25 | Customer outstanding | Ledger balance per customer, advances shown apart | Yes |
| 26 | Vendor outstanding | Ledger balance per vendor | Yes |
| 27 | Receivables ageing | Open invoices by days past due | Yes |
| 28 | Payables ageing | Open vendor invoices by days past due | Yes |
| 29 | TDS report | Deducted, deposited, pending by section | No |
| 30 | Tax liability | GST and TDS payable from the ledger | No |
| 31 | Expense report | By category, event, branch | Yes |
| 32 | Purchase consumption | Bought, used, wasted, left per event | No |
| 33 | Rental utilisation | Days out ÷ days available | Part |
| 34 | Vehicle utilisation | Trip days ÷ days available, cost per km | No |
| 35 | Goods in transit | What is out, where, since when | No |
| 36 | Production cost | Planned against actual per order | No |
| 37 | Employee payroll | Earnings, deductions, net by period | No |
| 38 | Customer collections | Receipts by customer, mode and date | Yes |
| 39 | Quotation conversion | Accepted ÷ decided, by count and value | Yes |
| 40 | Event revenue and cost | Line-by-line revenue and cost per event | Yes |

The 24 reports, 17 registers and 5 ledgers that exist today all stay, including those not on this list, such as attendance, meetings and client feedback.

**Gross profit** excludes salaries and overhead unless they are charged to the event, and says so on the report.

## 17. People, payroll and incentives

- **Attendance (today):** one check-in and check-out a day, with location; late after 15 minutes' grace; half day under 4 hours; corrections need a reason. The server must set the time and recompute the distance itself.
- **Payroll:** draft, calculated, approved, paid, locked. Uses salary structure, attendance, leave, overtime, advances and approved incentives. Statutory deductions (PF, ESI, professional tax, salary TDS) are configurable and were **not researched**; they need payroll advice.
- **Incentives:** base can be sales, collection, event profit, number of conversions, category or service; fixed or percentage, with minimum and cap.
  - Default trigger is **collection**, not booking as today.
  - Cancellation, credit note or refund reverses the entry; if already paid, it is recovered from the next one.
  - Nobody approves their own (already true today).

## 18. Import, export and backup

**Import:** upload → map columns → validate every row → preview with errors and duplicates → confirm → process as a job → report. Rows go through the **same services** as the screens, so permissions, tax and accounting rules apply. Financial imports are all-or-nothing. Undo deactivates masters and reverses transactions; it never deletes.

**Export:** Excel, CSV or PDF of the filtered list with chosen columns. Needs the export permission, respects field-level access, and is logged.

**Backup.** Two different things:

| | Tenant export | Disaster recovery |
|---|---|---|
| What | One company's data as files | The whole database |
| Who starts it | Authorised tenant administrator | Platform, automatic |
| Restores the system? | **No** | Yes |
| Where | Private encrypted storage, link expires | Supabase backups and point-in-time recovery, depending on plan |

A tenant export is restored into a **new** tenant for review, never over live books. The screen must say this plainly.

## 19. Document numbers

A series belongs to a document type, GST registration or branch, and financial year (April to March). The number is taken inside the issuing transaction with the row locked, so there are no duplicates, and a failed issue leaves no gap. A cancelled number is never reused. The format is checked for length when the series is set up (F5).

## 20. Messages and payment links

- In-app, email and WhatsApp are independent. If one fails, the business action still succeeds and the failure is shown with a retry.
- WhatsApp uses pre-approved templates and needs the customer's opt-in.
- A payment link stores tenant, customer, event, invoice or advance request, amount, expiry and status.
- Only a verified webhook creates a receipt. Paying twice creates an unallocated receipt for review.
- Reminder timing follows today's rules: meetings at 1 day, 1 hour and 15 minutes; follow-ups at 1 hour and at the time.
