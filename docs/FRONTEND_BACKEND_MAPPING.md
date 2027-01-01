# Frontend to backend mapping

Which backend endpoint, table and module each existing screen, service function and data collection needs.

**Status: plan.** No endpoint below exists yet. Paths are relative to `/api/v1`. Contracts are in [API_DOCUMENTATION.md](API_DOCUMENTATION.md), tables in [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md).

## 1. How to read this

1. Find the screen in section 2 to see what it loads.
2. Find the service function in section 3 to see which call replaces it.
3. Find the collection in section 4 to see where the data goes.

## 2. Screens

### Signed-in

| Route | Reads | Backend module |
|---|---|---|
| `/dashboard` | `GET /reports/dashboard`, `GET /me/preferences` | reports |
| `/leads` | `GET /leads` | crm |
| `/clients`, `/clients/[id]` | `GET /customers`, `GET /customers/:id`, `GET /customers/:id/ledger`, `GET /communications` | customers |
| `/meetings` | `GET /meetings` | crm |
| `/events`, `/events/new`, `/events/[id]` | `GET /events`, `GET /events/:id`, `GET /events/:id/financials`, plus the lists for each tab filtered by `eventId` | events |
| `/calendar` | `GET /calendar` | events |
| `/tasks` | `GET /tasks` | tasks |
| `/departments` | `GET /masters/departments`, `GET /reports/:reportId/data` | masters |
| `/inventory` | `GET /items`, `GET /stock/balances`, `GET /stock/movements`, `GET /stock/availability`, `GET /rental-orders` | inventory, rental |
| `/vendors`, `/vendors/[id]` | `GET /vendors`, `GET /vendors/:id`, `GET /vendors/:id/ledger` | vendors |
| `/procurement` | `GET /purchase-orders` | purchasing |
| `/quotations`, `/quotations/[id]` | `GET /quotations`, `GET /quotations/:id` | quotations |
| `/invoices` | `GET /invoices`, `GET /receipts` | billing |
| `/finance` | `GET /events/:id/financials`, `GET /purchase-invoices`, `GET /expenses`, `GET /reports/:reportId/data` | billing, accounting |
| `/attendance` | `GET /attendance` | hrms |
| `/incentives` | `GET /incentives`, `GET /masters/commission-rules` | incentives |
| `/masters`, `/masters/venues` | `GET /masters/:type` | masters |
| `/registers` | `GET /reports/:reportId/data` | reports |
| `/ledgers` | `GET /customers/:id/ledger`, `GET /vendors/:id/ledger`, `GET /items/:id/ledger`, `GET /events/:id/ledger`, `GET /accounts/:id/ledger` | accounting |
| `/reports` | `GET /reports`, `GET /reports/:reportId/data` | reports |
| `/feedback` | `GET /feedback` | events |
| `/documents` | `GET /documents` | documents |
| `/notifications` | `GET /notifications` | notifications |
| `/responses` | None. Retired: public responses reach the server directly. | |
| `/settings` | `GET /tenant/profile`, `GET /tenant/settings/:group`, `GET /staff`, `GET /roles`, `GET /audit-logs` | tenants, staff |
| `/account` | `GET /me`, `GET /me/sessions` | auth |

### Public

| Route | Uses |
|---|---|
| `/` | Redirect only |
| `/login` | `POST /auth/login` |
| `/share/quote` | `GET /public/quotations/:token`, `POST /public/quotations/:token/response` |
| `/share/feedback` | `GET /public/feedback/:token`, `POST /public/feedback/:token` |
| `/store` | `GET /public/stores/:token`, `POST /public/stores/:token/bookings` |
| `/offline` | None |

## 3. Service functions

Every exported function in `src/services`. "Client" means it stays in the browser or becomes a display helper.

### `events.ts`

| Function | Replaced by |
|---|---|
| `saveClient` | `POST /customers`, `PATCH /customers/:id` |
| `archiveClient` | `POST /customers/:id/deactivate`, `POST /customers/:id/activate` |
| `addCommunication` | `POST /communications` |
| `saveLead` | `POST /leads`, `PATCH /leads/:id` |
| `moveLead` | `POST /leads/:id/stage` |
| `convertLeadToClient` | `POST /leads/:id/convert` |
| `createEvent` | `POST /events` |
| `updateEvent` | `PATCH /events/:id` (never changes status; re-checks reservations when dates change, F11) |
| `changeEventStatus` | `POST /events/:id/status` |
| `toggleMilestone`, `addMilestone` | `PUT /events/:id/milestones` |
| `saveFunction`, `removeFunction` | `PUT /events/:id/functions` |
| `saveDepartmentPlan`, `removeDepartmentPlan` | `PUT /events/:id/department-plans` |
| `closureChecks` | `GET /events/:id/closure-checks` |
| `closeEvent` | `POST /events/:id/close` (server re-runs the checks, F21) |
| `reopenEvent` | `POST /events/:id/reopen` |

### `sales.ts`

| Function | Replaced by |
|---|---|
| `createQuotation` | `POST /quotations` |
| `saveQuotation` | `PATCH /quotations/:id` |
| `reviseQuotation` | `POST /quotations/:id/revise` |
| `setQuoteStatus` | `POST /quotations/:id/submit`, `POST /quotations/:id/send`, `POST /quotations/:id/decision` |
| `approveQuoteInternally` | `POST /quotations/:id/approve` |
| `importVendorLines` | `POST /quotations/:id/import-vendor-lines` |
| `convertToBooking` | `POST /quotations/:id/convert` |
| `createInvoice` | `POST /invoices` |
| `issueInvoice` | `POST /invoices/:id/issue` |
| `voidInvoice` | `POST /invoices/:id/cancel` |
| `applyAdvance` | `POST /receipts/:id/allocate` |
| `issueCreditNote` | `POST /credit-notes` |
| `recordClientPayment` | `POST /receipts` |
| `recordRefund` | `POST /refunds` |
| `saveMilestones` | `PUT /sales-orders/:id/milestones` |

### `vendors.ts`

| Function | Replaced by |
|---|---|
| `saveVendor` | `POST /vendors`, `PATCH /vendors/:id` |
| `addVendorFeedback` | `POST /vendors/:id/feedback` |
| `saveCatalogueItem` | `POST /masters/services`, `PUT /vendors/:id/catalogue` |
| `priceHistory` | `GET /vendors/:id/price-history` |
| `addAssignment` | `POST /purchase-orders` |
| `saveAgreement` | `PATCH /purchase-orders/:id` |
| `setAgreementStatus` | `POST /purchase-orders/:id/send`, `POST /purchase-orders/:id/confirm`, `POST /purchase-orders/:id/approve` |
| `reviseAgreement` | `POST /purchase-orders/:id/revise` |
| `createPurchaseOrder` | `POST /purchase-orders/:id/issue` |
| `recordDelivery` | `POST /goods-receipts` (services: a service acceptance line) |
| `cancelAgreement`, `removeDraftAgreement` | `POST /purchase-orders/:id/cancel` |
| `recordBill` | `POST /purchase-invoices` |
| `setBillStatus` | `POST /purchase-invoices/:id/approve`, `POST /purchase-invoices/:id/dispute`, `POST /purchase-invoices/:id/cancel` |
| `payVendor` | `POST /vendor-payments` |
| `blankLine`, `newScheduleItem` | Client |

### `ops.ts`

| Function | Replaced by |
|---|---|
| `saveExpense` | `POST /expenses`, `PATCH /expenses/:id` |
| `setExpenseStatus` | `POST /expenses/:id/approve`, `POST /expenses/:id/reject`, `POST /expenses/:id/pay` |
| `saveTask` | `POST /tasks`, `PATCH /tasks/:id` |
| `setTaskStatus` | `POST /tasks/:id/status` |
| `addTaskComment` | `POST /tasks/:id/comments` |
| `toggleChecklist`, `addChecklistItem` | `PUT /tasks/:id/checklist` |
| `addAttachment` | `POST /files` (real files; today only the name is kept) |
| `deleteTask` | `POST /tasks/:id/status` with `Archived` |
| `saveInventoryItem` | `POST /items`, `PATCH /items/:id` |
| `adjustStock` | `POST /stock/adjustments` |
| `allocateStock` | `POST /reservations`, `PATCH /reservations/:id` |
| `releaseAllocation` | `POST /reservations/:id/release` |
| `dispatchStock` | `POST /dispatches` |
| `returnStock`, `recordLoss` | `POST /returns` |
| `markRead`, `markAllRead` | `POST /notifications/read` |
| `clearNotifications` | `POST /notifications/dismiss` |
| `syncAlerts`, `syncReminders` | Scheduled jobs |
| `simulateBusinessEvent` | Removed (F20) |

### `crm2.ts`

| Function | Replaced by |
|---|---|
| `setLeadTemperature`, `assignLeadOwner` | `PATCH /leads/:id` |
| `computeIncentive`, `matchRule`, `accrueIncentiveInDraft` | Incentive service, run from events |
| `setIncentiveStatus` | `POST /incentives/:id/approve`, `POST /incentives/:id/reject`, `POST /incentives/:id/pay` |
| `addManualIncentive` | `POST /incentives` |
| `saveIncentiveRule` | `POST /masters/commission-rules`, `PATCH /masters/commission-rules/:id` |
| `meetingConflicts` | Returned as `warnings` by the meeting endpoints |
| `saveMeeting` | `POST /meetings`, `PATCH /meetings/:id` |
| `completeMeeting` | `POST /meetings/:id/complete` |
| `saveMinutes` | `POST /meetings/:id/minutes` |
| `priceFor` | `GET /pricing/resolve` |
| `savePriceList` | `POST /masters/price-lists`, `PATCH /masters/price-lists/:id` |
| `setClientPriceList` | `PATCH /customers/:id` |
| `saveVenue` | `POST /masters/venues`, `PATCH /masters/venues/:id` |
| `saveGuest`, `deleteGuest`, `setRsvp` | `POST /events/:id/guests`, `PATCH /events/:id/guests/:guestId`, `DELETE /events/:id/guests/:guestId` |
| `importGuests` | `POST /imports` |
| `saveRunItem`, `deleteRunItem`, `toggleRunDone` | `PUT /events/:id/run-of-show` |
| `setCrew` | `PUT /events/:id/crew` |
| `createQuoteShare`, `revokeQuoteShare` | `POST /quotations/:id/share`, `DELETE /quotations/:id/share` |
| `applyQuoteResponse` | `POST /public/quotations/:token/response` |
| `createFeedbackLink` | `POST /events/:id/feedback-link` |
| `applyFeedbackResponse` | `POST /public/feedback/:token` |
| `saveDashboardLayout` | `PUT /me/preferences` |
| `saveDocTemplates` | `PUT /document-templates/:id` |
| `exportBackup` | `POST /backups` |
| `importBackup` | `POST /backups/:id/restore` (see [limits](BUSINESS_LOGIC_DOCUMENTATION.md#18-import-export-and-backup)) |

### `rentals.ts`, `auth.ts`, `attendance.ts`, `admin.ts`, `documents.ts`, `core.ts`

| Function | Replaced by |
|---|---|
| `bookingShortages` | `GET /stock/availability` |
| `saveStoreSettings` | `PUT /tenant/settings/:group` (`store`) |
| `storeToken` | `POST /rental-store/token` |
| `setStoreListing`, `setItemImage` | `PATCH /items/:id`, `POST /files` |
| `receiveBooking` | `POST /public/stores/:token/bookings` |
| `setBookingStatus` | `POST /rental-orders/:id/confirm`, `POST /rental-orders/:id/decline`, `POST /rental-orders/:id/cancel`, then `POST /dispatches` and `POST /returns` |
| `login`, `logout`, `changePassword` | `POST /auth/login`, `POST /auth/logout`, `POST /auth/password/change` |
| `createStaff` | `POST /staff/invitations` (an emailed invitation replaces the shown password) |
| `resetPassword` | `POST /staff/:id/reset-password` |
| `unlockAccount` | `POST /staff/:id/unlock` |
| `setUserActive` | `POST /staff/:id/deactivate`, `POST /staff/:id/activate` |
| `updateStaff` | `PATCH /staff/:id` |
| `checkIn`, `checkOut` | `POST /attendance/check-in`, `POST /attendance/check-out` |
| `regularize` | `POST /attendance/regularise` |
| `saveAttendanceSettings`, `updateSettings` | `PUT /tenant/settings/:group` |
| `getPosition`, `haversine`, `nearestOffice`, `todaysRecord`, `workedHours` | Client. The server recomputes distance and status itself. |
| `upsert`, `saveDepartment`, `moveDepartment` | `POST /masters/:type`, `PATCH /masters/:type/:id` |
| `setRolePermissions` | `PUT /roles/:id/permissions` |
| `resetAll` | Removed. Demo tenants are re-seeded by a script. |
| `storeDocument`, `generateQuotationDoc`, `generateRequirementDoc`, `generatePODoc`, `generateInvoiceDoc`, `generateReceiptDoc`, `generateExpenseReport`, `generateEventSummary`, `generateSettlement` | `POST /documents` |
| `getDocument` | `GET /documents/:id` |
| `nextNumber`, `logAudit`, `notify`, `authorize` | Server middleware and shared services |
| `currentUserId`, `findEvent`, `eventLabel` | Client |

## 4. Collections to tables

| Collection | Tables | Notes |
|---|---|---|
| `settings` | `tenants`, `tenant_settings`, `gst_registrations`, `number_series`, `tax_rates`, `uoms`, `document_templates` | Split up. One object can't be validated or audited well. |
| `roles` | `roles`, `role_permissions` | |
| `users`, `credentials` | `auth.users` (Supabase), `profiles`, `memberships`, `employees` | Password hashes are **not** migrated. Users are invited again. |
| `departments` | `departments` | |
| `eventTypes` | `event_types`, `event_type_templates` | |
| `clients` | `customers`, `customer_addresses`, `contacts` | `address` becomes the first billing address |
| `communications` | `communications` | |
| `leads` | `leads` | |
| `events` | `events`, `event_functions`, `event_milestones`, `event_department_plans`, `event_crew` | |
| `vendors` | `vendors`, `contacts`, `vendor_bank_accounts`, `vendor_feedback`, `vendor_unavailability`, `files` | Bank details get their own permission |
| `catalogue` | `services` (company scope), `vendor_catalogue_items` (vendor scope) | |
| `assignments` | `purchase_orders`, `purchase_order_lines`, `purchase_order_versions`, `payment_schedules` | An agreement becomes a PO of kind `service` or `goods` |
| `bills` | `purchase_invoices`, `purchase_invoice_lines` | |
| `quotations` | `quotations`, `quotation_versions`, `quotation_sections`, `quotation_lines`, `share_links` | Lines live on the version |
| `salesOrders` | `sales_orders`, `payment_schedules` | |
| `invoices` | `invoices`, `invoice_lines`, `invoice_tax_lines` | Proforma becomes an `advance_requests` row, not an invoice |
| `payments` | `receipts`, `vendor_payments`, `refunds`, `payment_allocations` | |
| `expenses` | `expenses`, `expense_allocations` | |
| `tasks` | `tasks`, `task_dependencies`, `task_checklist_items`, `task_comments`, `files` | |
| `inventory` | `items`, `stock_balances` | `total`, `damaged`, `unavailable` become opening balances by condition |
| `allocations` | `stock_reservations`, `dispatches`, `stock_returns` | |
| `movements` | `stock_movements` | Too sparse to rebuild balances from. Start from opening stock. |
| `notifications` | `notifications`, `notification_recipients` | Fixes F22 |
| `audit` | `audit_logs` | Demo history is not migrated |
| `documents` | `documents`, `files` | |
| `attendance` | `attendance_records`, `attendance_punches` | |
| `incentiveRules` | `commission_rules` | |
| `incentives` | `incentive_entries` | |
| `meetings` | `meetings`, `meeting_attendees`, `meeting_minutes` | |
| `priceLists` | `price_lists`, `price_list_items` | |
| `venues` | `venues`, `venue_halls` | |
| `guests` | `event_guests` | |
| `runOfShow` | `event_run_items` | |
| `feedback` | `event_feedback`, `share_links` | |
| `dashboardLayouts` | `user_preferences` | |
| `rentalBookings` | `rental_orders`, `rental_order_lines` | |

## 5. How the frontend moves to the API

**The problem.** Service functions return immediately and screens read from memory. An API is asynchronous and returns pages, not the whole database. 57 UI files call `useDB`, most taking the entire store.

**The approach.** Keep the screens; change what sits behind them.

1. Add an API client (`src/lib/api`) that handles the base URL, access token, one silent refresh on 401, correlation IDs, and converts error responses to the existing `Result` shape.
2. Generate TypeScript types from the OpenAPI document, so a contract change breaks the build and not a customer.
3. Add query hooks per resource. TanStack Query is the proposal: it is from the same family as the table library already in use. It is a new dependency and needs your approval.
4. Move one module at a time: its hooks, then its service functions, which keep their names and arguments but return a promise.
5. Show the skeletons, empty states and error messages the component library already has.
6. Switch each table to server-side paging, sorting and filtering.
7. Remove `useDB`, the demo data and the browser credentials when the last module has moved.

**Order.** Sign-in and staff, masters, customers and leads, events and tasks, quotations, billing, vendors and purchasing, inventory and rentals, team, reports.

**Don't run half a module on each side.** An event in the database can't refer to a client in `localStorage`. During the move, an environment switch selects demo or API mode for the whole app, and API mode hides modules that haven't moved.

**Other changes the frontend needs**

| Change | Why |
|---|---|
| `connect-src` in `next.config.ts` must allow the API origin | It is `'self'` today, so every API call would be blocked |
| `img-src` must allow the storage origin | Photos and logos come from signed links |
| Permission codes | `GET /me` returns the new codes and the 19 old ones, so the existing checks keep working |
| Share links | Short server tokens replace the data carried in the link. Old links stop working and must be sent again. |
| Service worker | Already skips `/api/` on its own origin and ignores other origins. No change needed. |

## 6. Screens that need to be built

The requirements include workflows with no screen today. They should follow the current design system.

Branches and warehouses, goods receipts, transfers and stock counts, dispatch and return, vehicles and trips, the driver interface, accounts and journals, petty cash, bank reconciliation, GST and TDS set-up and registers, e-invoice and e-way bill status, production, leave, shifts and payroll, integrations, import wizard, backups, module switches, subscription, and the separate platform administration area.
