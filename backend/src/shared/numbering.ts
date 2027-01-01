import type { Tx } from "../database/database.js";
import type { Ctx } from "./context.js";
import { AppError, invalid } from "./errors.js";
import { financialYearOf } from "./financial-year.js";

export interface SeriesInput { docType: string; scopeId: string | null; financialYear: string; prefix: string; pad: number; maxLength: number | null }

const format = (s: { prefix: string; financial_year: string; pad: number }, n: number) => `${s.prefix}/${s.financial_year}/${String(n).padStart(s.pad, "0")}`;

export async function createSeries(tx: Tx, ctx: Ctx, input: SeriesInput): Promise<void> {
  const length = format({ prefix: input.prefix, financial_year: input.financialYear, pad: input.pad }, 1).length;
  if (input.maxLength !== null && length > input.maxLength) {
    throw invalid("prefix", `Numbers would be ${length} characters. The limit for this series is ${input.maxLength}.`);
  }
  await tx.insertInto("number_series").values({
    tenant_id: ctx.tenantId, doc_type: input.docType, scope_id: input.scopeId, financial_year: input.financialYear,
    prefix: input.prefix, pad: input.pad, max_length: input.maxLength, created_by: ctx.userId,
  }).execute();
}

/**
 * Takes the next number. Call it only while issuing, inside the issuing transaction: the series row
 * stays locked until commit, so there are no duplicates, and a failed issue leaves no gap.
 */
export async function takeNumber(tx: Tx, ctx: Ctx, docType: string, scopeId: string | null, date: string): Promise<string> {
  const year = financialYearOf(date);
  const take = () => tx.updateTable("number_series").set((eb) => ({ next_no: eb("next_no", "+", 1) }))
    .where("tenant_id", "=", ctx.tenantId).where("doc_type", "=", docType).where("financial_year", "=", year)
    .where("scope_id", "is not distinct from", scopeId)
    .returning(["prefix", "financial_year", "pad", "max_length", "next_no"]).executeTakeFirst();
  const row = (await take()) ?? (await openYear(tx, ctx, docType, scopeId, year), await take());
  if (!row) throw new AppError("MAPPING_MISSING", "Set up a number series for this document type first.");
  const number = format(row, row.next_no - 1);
  if (row.max_length !== null && number.length > row.max_length) {
    throw new AppError("SERIES_FULL", "This number series has no room left. Set up a shorter prefix.");
  }
  return number;
}

/** On 1 April the format carries over and counting restarts, so nobody has to set it up that morning. */
async function openYear(tx: Tx, ctx: Ctx, docType: string, scopeId: string | null, year: string): Promise<void> {
  const last = await tx.selectFrom("number_series").select(["prefix", "pad", "max_length"])
    .where("tenant_id", "=", ctx.tenantId).where("doc_type", "=", docType).where("scope_id", "is not distinct from", scopeId)
    .where("financial_year", "<", year).orderBy("financial_year", "desc").limit(1).executeTakeFirst();
  if (!last) return;
  await tx.insertInto("number_series").values({ tenant_id: ctx.tenantId, doc_type: docType, scope_id: scopeId, financial_year: year, ...last })
    .onConflict((c) => c.columns(["tenant_id", "doc_type", "scope_id", "financial_year"]).doNothing()).execute();
}
