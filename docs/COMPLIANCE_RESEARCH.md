# GST and TDS research

What was found about the Indian tax rules Evently must support, how reliable each point is, and what a professional must confirm.

> **This is not tax advice and is not ready to be coded as fact.** Most official pages refused automated reading, so many points rest on commentary. Nothing here goes live until a chartered accountant has approved it.

**Researched:** 2 January 2027

| Mark | Meaning |
|---|---|
| 🟢 | Read on, or shown in a search excerpt from, a government site |
| 🟡 | From tax commentary only |
| 🔴 | Not confirmed. Do not rely on it. |

## 1. What this means for the product

1. **Rates, sections and thresholds change often.** In 16 months: new GST slabs, a new Income-tax Act and wider e-invoicing. Rules must be dated data, not code.
2. **Most event companies issue service invoices.** E-invoicing depends on turnover and customer type; e-way bills depend on goods moving. They are separate questions.
3. **Sending your own goods to an event and back can need documents even with no sale.** This affects nearly every event.

## 2. GST on sales

| Topic | Finding | |
|---|---|---|
| Rate structure | From 22 September 2025 the main rates are 5% and 18%, with 40% for certain goods. The 12% and 28% slabs were largely withdrawn. [GST Council minutes](https://www.gstcouncil.gov.in/sites/default/files/Minutes/minutes_56th_gstcm.pdf), [FAQ](https://gstcouncil.gov.in/sites/default/files/2025-09/faq.pdf) | 🟢 |
| Rate for event management, tents, décor hire | Not found in a rate notification. Hiring goods without an operator may follow the rate of the goods. | 🔴 |
| Invoice contents | Supplier and recipient details and GSTIN, serial number unique in the year, date, HSN or SAC, description, quantity, value, taxable value, rate and amount by component, place of supply, reverse-charge flag, signature. [CBIC invoice rules](https://cbic-gst.gov.in/gst-invoice-rules.html) | 🟢 ¹ |
| Service invoice timing | Within 30 days of the supply. Same page. | 🟢 ¹ |
| Copies | Goods: three. Services: two. Same page. | 🟢 ¹ |
| Serial number length | Widely stated as 16 characters at most. The page read allows letters, digits, `-` and `/` but gives no limit. | 🔴 |
| Advance receipts | A receipt voucher is issued for an advance, showing the amount and the tax. Same page. | 🟢 ¹ |
| Advance when rate or place isn't known; refund voucher | Not covered by the page read | 🔴 |
| Credit and debit notes | Must refer to the original invoice and show value, rate and tax. Same page. | 🟢 ¹ |
| Composition for services | 6% (3% + 3%), with a Rs 50 lakh limit on the previous year's turnover; quarterly CMP-08, yearly GSTR-4. [Commentary](https://www.taxaj.com/gst-composition-scheme-for-service-providers-6-percent/) | 🟡 |

¹ The page uses early numbering (Rules 1 to 8) and has placeholder text. It matches the subject of Rules 46 to 55 in the final CGST Rules, but **check the wording against the current rules**.

### Place of supply

Under section 12(7) of the IGST Act, for organising events where supplier and customer are both in India:

| Customer | Place of supply | |
|---|---|---|
| Registered for GST | The customer's location | 🟡 |
| Not registered | Where the event is held | 🟡 |
| Event in several states for one price | A separate apportionment rule applies. Details not read. | 🔴 |
| Event outside India | Not read | 🔴 |

Sources: [CBIC section 12 page](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/acts/2017_IGST_Act/active/chapterv/section12_v1.00.html) (only excerpts visible), [commentary](https://www.taxwink.com/blog/place-of-supply-for-events-conferences-seminar).

**Design effect:** a Mumbai company running a wedding in Udaipur for an unregistered family may have to charge IGST. Today's single tax figure can't express that.

## 3. E-invoicing

| Topic | Finding | |
|---|---|---|
| Who | Turnover above Rs 5 crore in any year since 2017-18, counted across all GSTINs of one PAN | 🟡 |
| Which sales | To registered customers, and exports. Ordinary consumer sales are outside. | 🟡 |
| **New from 1 January 2027** | Covered businesses must also report purchases from unregistered suppliers under reverse charge, and imported services. Notification 04/2026-Central Tax. | 🟡 |
| 30-day limit | Turnover of Rs 10 crore or more must report within 30 days of the document date, since 1 April 2025. [GSTN advisory](https://www.mahagst.gov.in/public/uploads/gstnadvisory/1760531580_293%20Advisory%20Time%20Limit%20for%20Reporting%20e%20Invoice%20on%20the%20IRP%20Portal%20%20Lowering%20of%20Threshold%20to%20AATO%2010%20Crores%20and%20Above.pdf) | 🟢 |
| Cancellation window | Commonly stated as 24 hours. Not confirmed. | 🔴 |
| Exempt businesses | Exist, by notification. Full list not read. | 🔴 |

Source for the 🟡 rows: [TaxGuru on Notification 04/2026](https://taxguru.in/goods-and-service-tax/gst-invoicing-impact-notification-no-04-2026-central-tax-dated-26-10-2026.html).

**Design effect:** e-invoicing must work on **purchase** documents as well as sales.

## 4. Moving goods

### Delivery challan

Used when goods move for reasons other than a supply, such as your own props going to a venue. It needs number, date, sender, receiver, HSN, description, quantity, value and signature, in three copies. [CBIC page](https://cbic-gst.gov.in/gst-invoice-rules.html), rule 55 in the final numbering. 🟢 ¹

### E-way bill

All from [Taxmann on rule 138](https://www.taxmann.com/post/blog/e-way-bill-rules), 🟡.

| Topic | Finding |
|---|---|
| When | Consignment value above Rs 50,000, **including movements that are not a supply** |
| Value | Includes GST; for a challan, its declared value |
| Who | The registered person moving the goods, or the transporter |
| Validity | 1 day per 200 km; 1 day per 20 km for over-dimensional cargo |
| Cancel | Within 24 hours, if the goods didn't move |
| Extend | Around expiry, in exceptional circumstances |
| Vehicle change | Allowed any number of times while valid |
| Relief | Vehicle details may be skipped up to 50 km within a state; some goods and transport are exempt |

🔴 States may set a different limit for movements within the state. 🔴 No specific exemption for returnable event goods was found.

### How common movements are treated

| Movement | Challan | E-way bill |
|---|---|---|
| Own goods to a venue and back | Yes | Check by value and state |
| Rental goods to a customer | Yes, plus an invoice for the rent | Check by value and state |
| Goods sold | Tax invoice | Check by value and state |
| Flowers bought and sent straight to the venue | Vendor's invoice | Check; usually the vendor's duty |
| Service only, no goods | No | No |

The system **suggests and explains**; a person confirms.

## 5. TDS

The Income-tax Act 2025 replaced the 1961 Act from **1 April 2026**. Payments or credits up to 31 March 2026 follow the old Act. Salary is under section 392 and most other payments under section 393.

| Payment | New reference (section 393) | Old | Rate | Threshold |
|---|---|---|---|---|
| Contractors | Table 1, 6(i) | 194C | 1% or 2% | Rs 30,000 each, Rs 1 lakh a year |
| Professional fees | Table 1, 6(iii)(b) | 194J | 10% | Rs 50,000 |
| Technical services | Table 1, 6(iii)(a) | 194J | 2% | Rs 50,000 |
| Hire of plant and machinery | Table 1, 2(ii)(a) | 194-I | 2% | Rs 50,000 a month |
| Rent of land, building, furniture | Table 1, 2(ii)(b) | 194-I | 10% | Rs 50,000 a month |
| Commission, brokerage | Table 1, 1(ii) | 194H | 2% | Rs 20,000 |
| Purchase of goods | Table 1, 8(ii) | 194Q | 0.1% | Rs 50 lakh |
| Salary | Section 392 | 192 | Slab | |

All 🟡, from one table: [TaxGuru](https://taxguru.in/income-tax/tds-rates-income-tax-act-2025-1-april-2026.html). The official [rate page](https://www.incometaxindia.gov.in/w/tds-rates-1) refused automated reading.

| Topic | Finding | |
|---|---|---|
| No PAN | Section 397(2): the highest of the normal rate, the rate in force, or 20%. Some cases use 5%. One source disagreed. [Department FAQ](https://www.incometaxindia.gov.in/documents/d/guest/faqs-on-higher-rate-of-tds-under-section-397) exists but couldn't be read. | 🟡 |
| Lower or nil certificate | Section 395(1) | 🟡 |
| Returns | Form 138 for salary and Form 140 for other residents, replacing 24Q and 26Q. Due 31 July, 31 October, 31 January, 31 May. | 🟡 |
| Deposit | By the 7th of the next month; 30 April for March | 🟡 |
| TDS certificates, new form numbers | Not confirmed | 🔴 |
| TDS on the GST part | Commonly excluded when shown separately. Not confirmed under the new Act. | 🔴 |

Source for the second table: [CA Devesh Thakur](https://cadeveshthakur.com/tds-income-tax-act-2025-new-rules/).

**Design effect:** store both the old and new section references, with dates. Décor hire raises a real question: furniture (10%), equipment (2%) or a contract (1–2%)? The system must let an accountant decide this per vendor or service.

## 6. Open items for professional review

| # | Question | Blocks |
|---|---|---|
| R1 | SAC and GST rate for event management, décor, tent hire, equipment hire with and without operator, catering | Phase 5 |
| R2 | One package with venue, food and décor: composite, mixed or separate? | Phase 5 |
| R3 | GST on advances for services, and how it is adjusted | Phase 5 |
| R4 | Place of supply for multi-state and overseas events, and for venue and catering | Phase 5 |
| R5 | Maximum length and format of document numbers | Phase 3 |
| R6 | Challan and e-way bill for own goods going to an event and returning; state limits | Phase 5 |
| R7 | Exact scope of Notification 04/2026 and who is exempt from e-invoicing | Phase 5 |
| R8 | IRN cancellation window, and what follows after it | Phase 7 |
| R9 | TDS class for décor, lighting, sound, artists and photographers | Phase 5 |
| R10 | TDS base, timing, no-PAN rate and forms under the 2025 Act | Phase 5 |
| R11 | GST on damage penalties, deposits and cancellation charges | Phase 4 |
| R12 | Input credit limits on catering, vehicles and hospitality | Phase 5 |
| R13 | PF, ESI, professional tax and salary TDS. **Not researched.** | Phase 6 |
| R14 | How long records must be kept, and where | Before launch |

## 7. How rules are stored

Each rule carries its dates, source and approver:

```json
{
  "ruleSet": "gst.einvoice.applicability",
  "version": 3,
  "effectiveFrom": "2027-01-01",
  "effectiveTo": null,
  "conditions": { "turnoverAbovePaise": 5000000000, "documentTypes": ["b2b_sale", "export", "rcm_unregistered", "import_of_services"] },
  "source": "Notification 04/2026-Central Tax",
  "status": "draft",
  "approvedBy": null
}
```

- Only **approved** rules run. A draft rule can be previewed against real documents first.
- A rule that has been used is never edited. A new version gets a later start date.
- Every tax line stores the version that produced it.
- Platform staff publish statutory rule sets; tenants choose settings, not law.
- Someone must own a quarterly review. Software can't notice a new notification by itself.
