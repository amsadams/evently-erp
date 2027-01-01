# Security

How Evently protects each company's data, what is in place today and what the backend must add.

## 1. Today

> The deployed app is a **demo**. Anyone using a browser can read and change everything stored in that browser, including roles and password hashes. **Do not enter real customer, bank or tax data until the backend is live.**

What the frontend already does well:

- Content Security Policy, `X-Frame-Options: DENY`, `nosniff`, referrer and permissions policies
- Validation and size limits on everything decoded from a link
- No business data cached by the service worker
- PBKDF2 password hashing, lockout and idle sign-out (useful behaviour, not protection)

Known weakness in the CSP: `script-src` allows `'unsafe-inline'`. Move to nonces during integration.

Findings F15 to F23 in the [audit](PROJECT_AUDIT.md#7-findings-to-fix-not-copy) are access-control defects that the backend must not repeat. F15 is fixed in the frontend, but a browser check is not a security boundary, so the server must still enforce it.

**The backend's foundation** now enforces sections 3 to 6, 8 and 11 for what is built, tested locally. It is not deployed, so it protects nobody yet. Exceptions are listed in [section 13](#13-tests-that-must-pass).

## 2. What we defend against

| Threat | Main defence |
|---|---|
| One tenant reads another's data | Membership check, RLS, composite foreign keys |
| User changes an ID in a URL | Every lookup is scoped by tenant, then branch, warehouse and assignment. Another tenant's record returns `404`. |
| User raises their own access | Role rank rules, section 5 |
| Stolen session | Short access token, rotating refresh token, session list and revoke |
| Fake payment confirmation | Signed webhooks only; browser success is ignored |
| Repeated or replayed request | Idempotency keys, unique provider event IDs |
| Malicious upload | Type, size and content checks; private storage |
| Insider changes the books | Immutable postings, maker-checker, append-only audit |
| Leaked secrets | Server-only keys, encryption at rest, redacted logs |

## 3. Authentication

Supabase Auth holds identities and passwords. The browser never talks to it directly.

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant S as Supabase Auth
  B->>A: POST /auth/login
  A->>A: rate limit by IP and email
  A->>S: verify password
  S-->>A: access and refresh tokens
  A-->>B: access token in the body,<br/>refresh token in an httpOnly cookie
  B->>A: request with Bearer token
  A->>A: verify signature with the public keys
  B->>A: POST /auth/refresh (cookie)
  A-->>B: new pair, old refresh token invalid
```

| Topic | Rule |
|---|---|
| Access token | Kept in memory only, about 15 minutes. Supabase's default is an hour, so this must be set in the project. |
| Refresh token | `HttpOnly`, `Secure`, `SameSite=Strict`, path limited to the auth routes |
| Verification | Against the project's published signing keys, checking issuer, audience and expiry. This needs [asymmetric signing keys](https://supabase.com/docs/guides/auth/jwts) turned on. |
| Deactivation and sign-out | Membership and the session are checked on each request, so access stops at once and doesn't wait for the token to expire |
| Errors | Same message and similar timing whether or not the account exists |
| Lockout | 5 failures, 15 minutes, for each email. The same for every company, because one person may belong to several. Unknown emails are counted too, so a lockout doesn't reveal an account. Plus a limit by IP. |
| New staff | Emailed invitation: single use, 72 hours, stored hashed. No password is shown to an administrator. An invitation can't take over an existing account: its own password is needed. |
| Second factor | Required for platform administrators; recommended for owners and finance roles |

**CSRF.** Business endpoints need the `Authorization` header, which another site can't add. Only refresh and logout use the cookie; they also check `Origin` and require a custom header.

## 4. Authorisation

A request passes only if **all** of these hold:

1. Valid token
2. Active membership in the tenant, and the tenant is not suspended
3. Role has the permission
4. Module enabled
5. Record is within the user's branches and warehouses
6. Extra rules for the record: assignment (drivers), maker-checker, document state

Permissions are `resource.action`. Actions: `view`, `create`, `edit`, `delete`, `approve`, `reject`, `export`, `print`, `cancel`, `manage_settings`, `view_financial`.

`view_financial` is separate on purpose: a store executive can open an event without seeing its margin. Fields the user may not see are **left out of the response**, not hidden by the screen.

### Default roles

| Role | Scope in short |
|---|---|
| Super Admin | Platform only. No tenant business data by default. |
| Tenant Owner | Everything, including subscription. At least one must remain. |
| Tenant Admin | Everything except subscription and ownership |
| General Manager | All operations, approvals and financial view |
| Accounts Manager | Billing, purchasing invoices, accounting, tax |
| Inventory Manager | Items, stock, adjustments with approval |
| Purchase Manager | Vendors, requisitions, orders, receipts |
| Sales Manager | Leads, customers, quotations including approval |
| Event Manager | Assigned events, tasks, crew, reservations |
| Store Manager | One or more warehouses: receive, issue, return, count |
| Store Executive | Same warehouses, no adjustments or approvals |
| Billing Executive | Draft and issue invoices, record receipts |
| Driver | Own trips only |
| HR Manager, HR Executive | Employees and attendance; payroll for the manager |
| Production Manager, Production Executive | Production orders; costs for the manager |
| Custom | Built by the tenant |

### The 19 existing codes

`GET /me` returns these too, derived from the new ones, so current screens keep working during the move.

| Old code | New permissions |
|---|---|
| `events.read`, `events.write` | `events.view`; `events.create`, `events.edit`, `events.cancel` |
| `clients.read`, `clients.write` | `customers.*` and `leads.*`, view or create and edit |
| `vendors.read`, `vendors.write` | `vendors.*` and `purchase_orders.*`, view or create and edit |
| `quotes.read`, `quotes.write`, `quotes.approve` | `quotations.view`; `quotations.create`, `quotations.edit`; `quotations.approve` |
| `finance.read`, `finance.write` | `invoices.view`, `accounting.view`, `view_financial`; `invoices.create`, `receipts.create`, `expenses.create` |
| `tasks.write` | `tasks.create`, `tasks.edit` |
| `inventory.write` | `stock.create`, `stock.edit` |
| `reports.read` | `reports.view` |
| `settings.manage` | `settings.manage_settings` |
| `audit.read` | `audit_logs.view` |
| `staff.manage` | `staff.create`, `staff.edit` |
| `attendance.manage` | `attendance.edit` |
| `incentives.manage` | `incentives.approve` |

## 5. Preventing escalation

These rules close F15 to F17.

1. Nobody can change their own role.
2. Nobody can grant a permission they don't hold.
3. Nobody can edit, reset, deactivate or invite someone at or above their own rank. Owners are the exception for other owners.
4. The last active owner can't be removed or downgraded.
5. Whoever created or last edited a document can't approve it. A tenant may relax this for small teams; the setting change is audited and the approval is marked.
6. Role changes apply on the next request.

## 6. Input and API protection

| Control | Rule |
|---|---|
| Validation | Zod on body, query and path. Unknown fields rejected. |
| SQL injection | Parameterised queries only. Sort and filter names come from a fixed list. |
| XSS | React escapes output; stored text is plain text; no raw HTML |
| Spreadsheet injection | Exported cells starting with `=`, `+`, `-` or `@` are escaped |
| CORS | Exact list of origins; no wildcard with credentials |
| Body size | 1 MB for JSON. Files go through signed uploads. |
| Rate limits | Starting values: login 10 a minute per IP; general 300 a minute per user; exports 10 an hour; public links 30 a minute per IP |
| Headers | Helmet defaults plus HSTS |
| Server-side requests | Only to fixed provider hosts. Tenants can't supply a URL the server will call. |
| Errors | No stack traces, SQL or table names. A correlation ID instead. |

## 7. Secrets

- The Supabase secret key and provider secrets exist **only** in the backend host's secret store.
- Nothing secret may start with `NEXT_PUBLIC_`; those values are in every visitor's browser.
- Tenant provider credentials are encrypted before storage with a key kept outside the database, and the API only ever returns the last four characters.
- Logs redact authorisation headers, cookies, passwords, tokens, bank numbers, PAN and webhook bodies.
- Rotation steps are in [DEPLOYMENT.md](DEPLOYMENT.md#7-rotating-secrets).

## 8. Files

Allowed: PDF, JPEG, PNG, WebP, XLSX, CSV. Not SVG or HTML. 10 MB by default. The server checks the file's real content, generates the stored name, and serves downloads as attachments through links that expire in about 5 minutes. Malware scanning needs a provider decision before launch.

## 9. Public links

Quotations, feedback and the rental store work without sign-in, so they get their own rules.

- At least 128 bits of randomness; only the hash is stored
- Tied to one document version, with expiry and revoke
- Return only what the page shows. No costs, other customers or internal notes.
- Strict rate limits, and one response per link unless the tenant reopens it
- Prices are always taken from the server, as the store does today
- Accepting a quotation records name, time, IP and version

## 10. Payments and webhooks

1. Read the raw body and verify the provider's signature. Otherwise answer `401`.
2. Store the event. If its ID was seen before, answer `200` and stop.
3. A job matches it to the payment link and checks tenant, amount and currency.
4. Create the receipt through the normal service, once.
5. Anything that doesn't match goes to a review queue, never to the books.

Evently never sees or stores card numbers.

## 11. Audit trail

Recorded with every change, in the same transaction: tenant, user, action, module, entity and ID, time, before and after values, IP address, correlation ID, and a reason where required.

Covers all 21 activities in the requirements, from sign-in to backups. Secrets and full bank or identity numbers are masked. Nobody can edit or delete entries through the application, including owners. Exports and denied attempts are logged too.

## 12. Personal data

The system holds names, phones, addresses, PAN, bank details, GPS positions from attendance, and salaries.

- Attendance location is taken only at check-in and check-out. Tell staff, and set how long it is kept.
- Guest lists include dietary notes. Keep them with the event and delete on a schedule.
- Financial records must be retained by law even when a person asks for deletion. Remove other personal data and keep the record.

India's Digital Personal Data Protection Act applies in principle. Its duties and dates were **not researched** here and need legal advice before launch.

## 13. Tests that must pass

**Passing** means it runs in `backend/tests` against a real PostgreSQL, with a local stand-in for Supabase Auth and storage.

| Test | Expected | State |
|---|---|---|
| Every endpoint without a token | `401` | Passing |
| Every endpoint with each default role | Matches the permission table | Passing |
| Tenant A uses tenant B's ID, on every route with an ID | `404`, and an audit entry | Passing |
| Query with no tenant context, as `erp_api` | Zero rows | Passing |
| Insert with another tenant's ID, as `erp_api` | Rejected by the database | Passing |
| Manager gives themselves Administrator | `403` | Passing |
| Creator approves own document | `403` | Phase 3, with the first approval |
| Webhook with a bad signature | `401`, nothing stored in the books | Phase 7 |
| Same webhook ten times at once | One receipt | Phase 7 |
| HTML renamed to `.pdf` | Rejected | Passing |
| Login limit exceeded | `429` | Passing |
| Driver opens another driver's trip | `404` | Phase 4 |
| Search the built frontend for secret keys | None found | Phase 9 |

**Still open in the foundation**

- The Supabase sign-in and storage adapters have never run against a real project.
- There is no way to enrol a second factor yet, so the `/platform` routes can't be used in practice. Create companies with `npm run tenant:create`.
- Rate limits are counted in each process, so several API instances multiply them.
- Uploaded files are checked for type and size, not for malware.

An independent penetration test should happen before the first paying tenant.
