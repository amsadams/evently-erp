# Development log

Newest first. Update it at every milestone. Record what actually happened: if a test wasn't run, say so.

## Status

| Phase | State |
|---|---|
| Frontend v1 to v3 | Merged to `main` |
| 1 Audit and architecture | Written, waiting for review |
| 2 to 10 | Not started |

---

## 2027-01-02 · Registers open on the financial year

**Bug fixed:** the Registers page opened on the calendar year, so every January it hid the first nine months of the financial year. It now opens on April to March.
**New files:** `src/lib/calculations/periods.ts` (also used by Reports, replacing its own copy), `tests/periods.test.ts`
**Testing:** types and lint clean, 56 of 56 unit tests and 103 of 103 Playwright tests pass. The Registers browser test now checks the opening dates, then widens the period, so it no longer depends on the day it runs.
**Known issue:** the dashboard's "This year" filter still means the calendar year.

---

## 2027-01-02 · Frontend fixes for F1, F2, F3 and F15

**Bugs fixed**
- F15: staff changes are refused when the account or role has more access than the person making them, and nobody can change their own role. The staff screen hides those actions.
- F1: an advance can be applied to a tax invoice, once. Unused advances are shown separately on event, client, invoice and finance screens.
- F2, F3: credit notes reverse GST in proportion, are capped together at the invoice total and lower the balance. A fully credited invoice shows as *Credited*.
- Voiding an invoice frees its advance. An invoice with credit notes can't be voided.

**New files:** `tests/audit-fixes.test.ts`, `e2e/billing.spec.ts`
**Data:** payments have a new optional `applied` list. Older saves work without an upgrade. Credit notes issued before this change keep their zero tax.

**Testing**
- Types and lint on `src`, `tests` and `e2e` are clean. 54 of 54 unit tests pass, 19 of them new and seen failing first.
- Playwright: every spec file was run, and all pass except one in `features.spec.ts`, "registers and ledgers show running balances". The Registers page opens on the calendar year, so from 1 January 2027 it hides the 2026 demo invoices. It was not caused by these changes. Fixed in the entry above.

**Decision:** advances are applied by a person, not automatically. An advance is often a milestone of its own, and applying it to a different milestone's invoice would hide money still owed.

---

## 2027-01-02 · Phase 1 documentation

**Completed**
- Audited the frontend at commit `5c61c4b`
- Mapped every screen, service function and data collection to the planned backend
- Designed the architecture, schema, security model, business rules and API contract
- Researched GST and TDS, with a confidence mark on each point

**New files:** everything in `docs/`, `CLAUDE.md`, `backend/CLAUDE.md`
**Changed files:** `README.md` (links to the docs, corrected Node hosting command)
**Migrations, endpoints, application code:** none

**Testing:** application tests were not run, because no application code changed. The documents were checked by script for broken links, unmapped functions, collections and endpoints, and missing requirement items. Button names in the user guide were matched to the code. The diagrams were read through but not rendered.

**Found in the audit**
- 25 defects or unsafe rules, F1 to F25. Most serious: staff managers can make themselves Administrator (F15), advances are not applied to final invoices (F1), and profit includes GST (F24).
- They were recorded, not fixed, in this step. See the entry above for the four fixed since.

**Decisions**

| Decision | Reason |
|---|---|
| The browser uses only the Express API | One place to enforce access |
| Posting service built in Phase 2, not 5 | Invoices in Phase 3 need journals from the first day |
| Tax rules stored as dated, approved data | Three major changes in 16 months |
| Proforma separated from invoices | It is a request for money, not a statutory document |

**Known issues**
- Several official tax pages refused automated reading. Items marked 🔴 in the compliance document are unconfirmed.
- Cloudflare builds of non-`main` branches have failed while `main` succeeds. The cause is not confirmed; the build log needs the account owner's sign-in.

**Next:** review, decisions O1 to O4, then Phase 2.

---

## 2026-12-23 · Frontend v3 (PR 2)

Rental store, meeting minutes, reminders, per-document designer, 24 reports, feedback page, fixes, permission checks in every staff write. Before merge: 35 unit and 100 Playwright tests passed; build, lint and types clean.

## 2026-12-20 · Frontend v2 (PR 1)

Staff logins, attendance, incentives, leads, meetings, price lists, share links, document designer, themes, dashboard, masters, registers, ledgers, event extras, calendar.

## 2026-10-19 · Initial frontend

First release and Cloudflare build set-up.

---

## Template

```markdown
## YYYY-MM-DD · Title

**Completed**
**New files** / **Changed files**
**Migrations** / **Endpoints**
**Business rules implemented**
**Bugs fixed**
**Testing:** command, result, what was not run
**Decisions:** what and why
**Known issues**
**Next**
```
