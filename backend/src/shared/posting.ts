import { createHash, randomUUID } from "node:crypto";
import { sql } from "kysely";
import type { Tx } from "../database/database.js";
import type { Ctx } from "./context.js";
import { AppError, notFound } from "./errors.js";
import { sumPaise, type Paise } from "./money.js";

export interface JournalLine {
  /** What the amount is for ("receivable", "sales"). The company's ledger mapping decides the account. */
  account?: string;
  accountId?: string;
  debit?: Paise;
  credit?: Paise;
  party?: { type: "customer" | "vendor" | "employee"; id: string };
  eventId?: string;
  memo?: string;
}
export interface JournalInput {
  /** Names the business event, for example "invoice:{id}:issue". One journal per key, ever. */
  postingKey: string;
  date: string;
  source: { type: string; id: string | null };
  narration: string;
  lines: JournalLine[];
}
interface Options { allowSoftClosed?: boolean; reverses?: string }

/** Posts one balanced journal and returns its ID. Repeating the same event returns the same journal. */
export async function postJournal(tx: Tx, ctx: Ctx, input: JournalInput, options: Options = {}): Promise<string> {
  const debit = sumPaise(input.lines.map((l) => l.debit ?? 0)), credit = sumPaise(input.lines.map((l) => l.credit ?? 0));
  if (debit !== credit || debit <= 0) throw new Error("Journal does not balance"); // a bug in the caller, not a user's mistake
  const accounts = await resolveAccounts(tx, ctx, input.lines);
  const periodId = await openPeriod(tx, ctx, input.date, options.allowSoftClosed ?? false);

  const id = randomUUID();
  const hash = createHash("sha256").update(JSON.stringify([input.date, input.lines])).digest("hex");
  const inserted = await tx.insertInto("journals").values({
    id, tenant_id: ctx.tenantId, period_id: periodId, journal_date: input.date, posting_key: input.postingKey,
    source_type: input.source.type, source_id: input.source.id, narration: input.narration, total_paise: debit,
    line_count: input.lines.length, content_hash: hash, reverses_journal_id: options.reverses ?? null, created_by: ctx.userId,
  }).onConflict((c) => c.columns(["tenant_id", "posting_key"]).doNothing()).returning("id").executeTakeFirst();

  if (!inserted) {
    const earlier = await tx.selectFrom("journals").select(["id", "content_hash"]).where("tenant_id", "=", ctx.tenantId).where("posting_key", "=", input.postingKey).executeTakeFirstOrThrow();
    if (earlier.content_hash !== hash) throw new AppError("IDEMPOTENCY_MISMATCH", "This was already posted with different amounts.");
    return earlier.id;
  }
  await tx.insertInto("journal_lines").values(input.lines.map((l, i) => ({
    tenant_id: ctx.tenantId, journal_id: id, line_no: i + 1, journal_date: input.date, account_id: accounts[i]!,
    debit_paise: l.debit ?? 0, credit_paise: l.credit ?? 0, party_type: l.party?.type ?? null, party_id: l.party?.id ?? null,
    event_id: l.eventId ?? null, memo: l.memo ?? null,
  }))).execute();
  return id;
}

/** The only way to correct a journal: an equal and opposite one. */
export async function reverseJournal(tx: Tx, ctx: Ctx, journalId: string, input: { date: string; reason: string }, options: Options = {}): Promise<string> {
  const journal = await tx.selectFrom("journals").selectAll().where("tenant_id", "=", ctx.tenantId).where("id", "=", journalId).executeTakeFirst();
  if (!journal) throw notFound("Journal");
  const lines = await tx.selectFrom("journal_lines").selectAll().where("tenant_id", "=", ctx.tenantId).where("journal_id", "=", journalId).orderBy("line_no").execute();
  return postJournal(tx, ctx, {
    postingKey: `journal:${journalId}:reverse`, date: input.date, source: { type: journal.source_type, id: journal.source_id },
    narration: `Reversal: ${input.reason}`,
    lines: lines.map((l) => ({
      accountId: l.account_id,
      ...(l.credit_paise > 0 ? { debit: l.credit_paise } : { credit: l.debit_paise }),
      ...(l.party_type && l.party_id ? { party: { type: l.party_type as "customer", id: l.party_id } } : {}),
      ...(l.event_id ? { eventId: l.event_id } : {}),
    })),
  }, { ...options, reverses: journalId });
}

async function resolveAccounts(tx: Tx, ctx: Ctx, lines: JournalLine[]): Promise<string[]> {
  const keys = [...new Set(lines.flatMap((l) => l.account ?? []))];
  const rows = keys.length === 0 ? [] : await tx.selectFrom("ledger_mappings").select(["key", "account_id"])
    .where("tenant_id", "=", ctx.tenantId).where("key", "in", keys).execute();
  const byKey = new Map(rows.map((r) => [r.key, r.account_id]));
  return lines.map((l) => {
    const id = l.accountId ?? byKey.get(l.account ?? "");
    if (!id) throw new AppError("MAPPING_MISSING", `Choose a ledger account for "${(l.account ?? "").replaceAll("_", " ")}" in accounting settings.`);
    return id;
  });
}

/** Finds the month's period, creating it when it is the first posting. The row stays locked against a close. */
async function openPeriod(tx: Tx, ctx: Ctx, date: string, allowSoftClosed: boolean): Promise<string> {
  const start = `${date.slice(0, 7)}-01`;
  const find = () => tx.selectFrom("accounting_periods").select(["id", "status"]).where("tenant_id", "=", ctx.tenantId).where("starts_on", "=", start).forShare().executeTakeFirst();
  let period = await find();
  if (!period) {
    const later = await tx.selectFrom("accounting_periods").select("id").where("tenant_id", "=", ctx.tenantId).where("status", "=", "locked").where("starts_on", ">", start).limit(1).executeTakeFirst();
    if (later) throw new AppError("PERIOD_LOCKED", "A later accounting period is already locked.");
    await tx.insertInto("accounting_periods").values({
      tenant_id: ctx.tenantId, starts_on: start, ends_on: sql<string>`(${start}::date + interval '1 month' - interval '1 day')::date`, created_by: ctx.userId,
    }).onConflict((c) => c.columns(["tenant_id", "starts_on"]).doNothing()).execute();
    period = await find();
  }
  if (!period) throw new Error("Accounting period could not be opened");
  if (period.status === "locked") throw new AppError("PERIOD_LOCKED", "This accounting period is locked.");
  if (period.status === "soft_closed" && !allowSoftClosed) throw new AppError("PERIOD_LOCKED", "This accounting period is closed. Ask a finance manager.");
  return period.id;
}
