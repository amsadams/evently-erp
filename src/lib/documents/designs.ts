import type { DB, DocKind, DocSnapshot, DocTemplate } from "@/types";
import {
  eventSummaryDoc, expenseReportDoc, invoiceDoc, minutesDoc, purchaseOrderDoc, quotationDoc, receiptDoc, reportDoc, runOfShowDoc, settlementDoc, vendorRequirementDoc,
} from "./builders";

/** Every document type the designer can style, grouped the way people look for them. */
export const DOC_GROUPS: { label: string; kinds: { kind: DocKind; label: string }[] }[] = [
  { label: "For clients", kinds: [{ kind: "Client Quotation", label: "Quotation" }, { kind: "Client Invoice", label: "Invoice" }, { kind: "Payment Receipt", label: "Receipt" }, { kind: "Credit Note", label: "Credit note" }, { kind: "Settlement Statement", label: "Settlement" }, { kind: "Meeting Minutes", label: "Meeting minutes" }] },
  { label: "For vendors", kinds: [{ kind: "Vendor Requirement", label: "Requirement" }, { kind: "Purchase / Work Order", label: "Work order" }] },
  { label: "For the team", kinds: [{ kind: "Run of Show", label: "Cue sheet" }, { kind: "Event Summary", label: "Event summary" }, { kind: "Expense Report", label: "Expense report" }, { kind: "Ledger Statement", label: "Ledger" }, { kind: "Business Report", label: "Business report" }] },
];
export const docKindLabel = (k: DocKind) => DOC_GROUPS.flatMap((g) => g.kinds).find((x) => x.kind === k)?.label ?? k;

/** Ready-made looks. A look sets the style only; content switches and wording stay as they are. */
export const DOC_LOOKS: { id: string; label: string; design: Partial<DocTemplate> }[] = [
  { id: "studio", label: "Studio", design: { accent: "#6D4AFF", headerColor: "", headerTextColor: "", tableHeadColor: "", tableHeadTextColor: "", textColor: "", headerStyle: "band", font: "helvetica", tableStyle: "striped", titleAlign: "auto", bodyAlign: "auto" } },
  { id: "letterhead", label: "Letterhead", design: { accent: "#7A1F2B", headerColor: "", headerTextColor: "", tableHeadColor: "#F3E9E4", tableHeadTextColor: "#7A1F2B", textColor: "#2B2024", headerStyle: "centered", font: "times", tableStyle: "grid", titleAlign: "center", bodyAlign: "auto" } },
  { id: "ledger", label: "Ledger", design: { accent: "#1F3A5F", headerColor: "", headerTextColor: "", tableHeadColor: "#1F3A5F", tableHeadTextColor: "#FFFFFF", textColor: "#1B2433", headerStyle: "classic", font: "helvetica", tableStyle: "grid", titleAlign: "auto", bodyAlign: "auto" } },
  { id: "botanic", label: "Botanic", design: { accent: "#0F5C4D", headerColor: "#0F5C4D", headerTextColor: "#F2EBD5", tableHeadColor: "#DCE8E0", tableHeadTextColor: "#0B3F35", textColor: "#1D2B27", headerStyle: "band", font: "helvetica", tableStyle: "striped", titleAlign: "left", bodyAlign: "auto" } },
  { id: "ink", label: "Ink", design: { accent: "#222831", headerColor: "", headerTextColor: "", tableHeadColor: "", tableHeadTextColor: "", textColor: "#222831", headerStyle: "minimal", font: "helvetica", tableStyle: "plain", titleAlign: "auto", bodyAlign: "auto" } },
  { id: "callsheet", label: "Call sheet", design: { accent: "#C2410C", headerColor: "#222831", headerTextColor: "#FFFFFF", tableHeadColor: "#C2410C", tableHeadTextColor: "#FFFFFF", textColor: "", headerStyle: "band", font: "helvetica", tableStyle: "grid", titleAlign: "left", bodyAlign: "auto" } },
];

/** A realistic sample for the preview: built from live records, else the newest stored document of that type. */
export function sampleDocument(db: DB, kind: DocKind): DocSnapshot | null {
  const cues = db.runOfShow[0]?.eventId;
  const event = db.events.find((e) => e.id === cues) ?? db.events[0];
  const invoice = (credit: boolean) => db.invoices.find((i) => (i.type === "Credit Note") === credit) ?? db.invoices[0];
  const minutes = db.meetings.find((m) => m.record) ?? db.meetings[0];
  const build: Partial<Record<DocKind, () => DocSnapshot | null>> = {
    "Client Quotation": () => (db.quotations[0] ? quotationDoc(db, db.quotations[0]) : null),
    "Client Invoice": () => (invoice(false) ? invoiceDoc(db, invoice(false)) : null),
    "Credit Note": () => (invoice(true) ? { ...invoiceDoc(db, invoice(true)), docLabel: "CREDIT NOTE" } : null),
    "Payment Receipt": () => { const p = db.payments.find((x) => x.category === "client"); return p ? receiptDoc(db, p) : null; },
    "Vendor Requirement": () => (db.assignments[0] ? vendorRequirementDoc(db, db.assignments[0]) : null),
    "Purchase / Work Order": () => (db.assignments[0] ? purchaseOrderDoc(db, db.assignments[0]) : null),
    "Expense Report": () => (event ? expenseReportDoc(db, event.id) : null),
    "Event Summary": () => (event ? eventSummaryDoc(db, event.id) : null),
    "Settlement Statement": () => (event ? settlementDoc(db, event.id) : null),
    "Run of Show": () => (event ? runOfShowDoc(db, event.id) : null),
    "Meeting Minutes": () => (minutes ? minutesDoc(db, minutes) : null),
    "Business Report": () => reportDoc(db, "Event list", "All dates", [["Events", String(db.events.length)]], ["Ref", "Event", "Status", "Start"], db.events.map((e) => [e.ref, e.title, e.status, e.startDate]), ["left", "left", "left", "left"]),
  };
  const s = build[kind]?.() ?? db.documents.find((d) => d.kind === kind)?.snapshot ?? (db.quotations[0] ? quotationDoc(db, db.quotations[0]) : null);
  return s && { ...s, kind };
}
