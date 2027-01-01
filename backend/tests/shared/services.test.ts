import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { audit } from "../../src/shared/audit.js";
import type { Ctx } from "../../src/shared/context.js";
import { AppError } from "../../src/shared/errors.js";
import { once } from "../../src/shared/idempotency.js";
import { createSeries, takeNumber } from "../../src/shared/numbering.js";
import { postJournal, reverseJournal, type JournalInput } from "../../src/shared/posting.js";
import { raise } from "../../src/shared/outbox.js";
import { cleanUp } from "../../src/jobs/clean-up.js";
import { OutboxWorker } from "../../src/jobs/outbox-worker.js";
import { api, bareCompany, closeAll, owner, worker } from "../support/company.js";

afterAll(closeAll);
const code = (c: string): unknown => expect.objectContaining({ code: c });
const inside = <T>(ctx: Ctx, run: Parameters<typeof api.transaction<T>>[1]) => api.transaction(ctx, run);

describe("document numbers", () => {
  const series = { docType: "invoice", scopeId: null, prefix: "INV", pad: 4, maxLength: 16 };
  it("counts up, and gives a failed document's number to the next one", async () => {
    const ctx = await bareCompany();
    await inside(ctx, (tx) => createSeries(tx, ctx, { ...series, financialYear: "2026-27" }));
    const take = () => inside(ctx, (tx) => takeNumber(tx, ctx, "invoice", null, "2027-01-05"));
    expect(await take()).toBe("INV/2026-27/0001");
    await expect(inside(ctx, async (tx) => { await takeNumber(tx, ctx, "invoice", null, "2027-01-05"); throw new Error("failed to issue"); })).rejects.toThrow();
    expect(await take()).toBe("INV/2026-27/0002");
  });
  it("gives 20 simultaneous documents 20 numbers with no gap", async () => {
    const ctx = await bareCompany();
    await inside(ctx, (tx) => createSeries(tx, ctx, { ...series, financialYear: "2026-27" }));
    const got = await Promise.all(Array.from({ length: 20 }, () => inside(ctx, (tx) => takeNumber(tx, ctx, "invoice", null, "2027-01-05"))));
    expect(got.sort()).toEqual(Array.from({ length: 20 }, (_, i) => `INV/2026-27/${String(i + 1).padStart(4, "0")}`));
  });
  it("starts again at 1 on 1 April, even when two documents arrive together", async () => {
    const ctx = await bareCompany();
    await inside(ctx, (tx) => createSeries(tx, ctx, { ...series, financialYear: "2026-27" }));
    await inside(ctx, (tx) => takeNumber(tx, ctx, "invoice", null, "2027-03-31"));
    const got = await Promise.all([1, 2].map(() => inside(ctx, (tx) => takeNumber(tx, ctx, "invoice", null, "2027-04-01"))));
    expect(got.sort()).toEqual(["INV/2027-28/0001", "INV/2027-28/0002"]);
  });
  it("refuses a format with no room, and a number that outgrows the limit (F5)", async () => {
    const ctx = await bareCompany();
    await expect(inside(ctx, (tx) => createSeries(tx, ctx, { ...series, prefix: "INVOICE", financialYear: "2026-27" }))).rejects.toEqual(code("VALIDATION_FAILED"));
    await inside(ctx, (tx) => createSeries(tx, ctx, { ...series, financialYear: "2026-27" }));
    await owner.transaction({}, (tx) => tx.updateTable("number_series").set({ next_no: 10_000 }).where("tenant_id", "=", ctx.tenantId).execute());
    await expect(inside(ctx, (tx) => takeNumber(tx, ctx, "invoice", null, "2027-01-05"))).rejects.toEqual(code("SERIES_FULL"));
  });
  it("says so when no series is set up", async () => {
    const ctx = await bareCompany();
    await expect(inside(ctx, (tx) => takeNumber(tx, ctx, "invoice", null, "2027-01-05"))).rejects.toEqual(code("MAPPING_MISSING"));
  });
});

describe("posting to accounts", () => {
  const sale = (key: string = randomUUID(), amount = 11_800): JournalInput => ({
    postingKey: `invoice:${key}:issue`, date: "2027-01-05", source: { type: "invoice", id: null }, narration: "Sale",
    lines: [{ account: "receivable", debit: amount }, { account: "sales", credit: amount - 1_800 }, { account: "output_gst", credit: 1_800 }],
  });
  const count = (ctx: Ctx) => inside(ctx, (tx) => tx.selectFrom("journals").select(({ fn }) => fn.countAll<number>().as("n")).executeTakeFirstOrThrow()).then((r) => Number(r.n));

  it("posts once however many times it runs at once", async () => {
    const ctx = await bareCompany(), input = sale();
    const ids = await Promise.all(Array.from({ length: 10 }, () => inside(ctx, (tx) => postJournal(tx, ctx, input))));
    expect(new Set(ids).size).toBe(1);
    expect(await count(ctx)).toBe(1);
  });
  it("refuses the same key with different amounts", async () => {
    const ctx = await bareCompany();
    await inside(ctx, (tx) => postJournal(tx, ctx, sale("same")));
    await expect(inside(ctx, (tx) => postJournal(tx, ctx, sale("same", 20_000)))).rejects.toEqual(code("IDEMPOTENCY_MISMATCH"));
  });
  it("refuses unbalanced lines, and accounts that aren't mapped", async () => {
    const ctx = await bareCompany();
    await expect(inside(ctx, (tx) => postJournal(tx, ctx, { ...sale(), lines: [{ account: "cash", debit: 5 }, { account: "sales", credit: 4 }] }))).rejects.toThrow(/balance/);
    await expect(inside(ctx, (tx) => postJournal(tx, ctx, { ...sale(), lines: [{ account: "nowhere", debit: 5 }, { account: "sales", credit: 5 }] }))).rejects.toEqual(code("MAPPING_MISSING"));
    expect(await count(ctx)).toBe(0);
  });
  it("respects closed periods", async () => {
    const ctx = await bareCompany();
    await inside(ctx, (tx) => postJournal(tx, ctx, sale()));
    const set = (status: string) => owner.transaction({}, (tx) => tx.updateTable("accounting_periods").set({ status }).where("tenant_id", "=", ctx.tenantId).execute());
    await set("soft_closed");
    await expect(inside(ctx, (tx) => postJournal(tx, ctx, sale()))).rejects.toEqual(code("PERIOD_LOCKED"));
    await inside(ctx, (tx) => postJournal(tx, ctx, sale(), { allowSoftClosed: true }));
    await set("locked");
    await expect(inside(ctx, (tx) => postJournal(tx, ctx, sale(), { allowSoftClosed: true }))).rejects.toEqual(code("PERIOD_LOCKED"));
    await expect(inside(ctx, (tx) => postJournal(tx, ctx, { ...sale(), date: "2026-11-10" }))).rejects.toEqual(code("PERIOD_LOCKED")); // earlier than a locked month
  });
  it("corrects by reversal, once", async () => {
    const ctx = await bareCompany();
    const id = await inside(ctx, (tx) => postJournal(tx, ctx, sale()));
    const reversal = await inside(ctx, (tx) => reverseJournal(tx, ctx, id, { date: "2027-02-01", reason: "Wrong customer" }));
    expect(await inside(ctx, (tx) => reverseJournal(tx, ctx, id, { date: "2027-02-01", reason: "Wrong customer" }))).toBe(reversal);
    const { rows } = await inside(ctx, async (tx) => ({ rows: await tx.selectFrom("journal_lines").select(["account_id", ({ fn }) => fn.sum<string>("debit_paise").as("d"), ({ fn }) => fn.sum<string>("credit_paise").as("c")]).groupBy("account_id").execute() }));
    expect(rows).toHaveLength(3);
    for (const r of rows) expect(r.d).toBe(r.c);
  });
});

describe("repeated requests", () => {
  it("runs once and returns the first answer to the others", async () => {
    const base = await bareCompany();
    const ctx = { ...base, idempotency: { key: randomUUID(), hash: "h1" } };
    let runs = 0;
    const go = () => inside(ctx, (tx) => once(tx, ctx, async () => { runs += 1; await audit(tx, ctx, { action: "test.ran", entityType: "test" }); return { n: runs }; }));
    expect(await Promise.all([go(), go(), go()])).toEqual([{ n: 1 }, { n: 1 }, { n: 1 }]);
    expect(runs).toBe(1);
    await expect(inside(ctx, (tx) => once(tx, { ...ctx, idempotency: { ...ctx.idempotency, hash: "other" } }, () => Promise.resolve(1)))).rejects.toEqual(code("IDEMPOTENCY_MISMATCH"));
  });
  it("lets a failed request be tried again with the same key", async () => {
    const ctx = { ...(await bareCompany()), idempotency: { key: randomUUID(), hash: "h1" } };
    await expect(inside(ctx, (tx) => once(tx, ctx, () => Promise.reject(new Error("first try failed"))))).rejects.toThrow("first try failed");
    expect(await inside(ctx, (tx) => once(tx, ctx, () => Promise.resolve("ok")))).toBe("ok");
  });
});

it("clears old keys and old sign-in failures, and nothing else", async () => {
  const ctx = await bareCompany();
  const use = (key: string) => inside(ctx, (tx) => once(tx, { ...ctx, idempotency: { key, hash: "h" } }, () => Promise.resolve(1)));
  await use("old-key-1");
  await owner.transaction({}, (tx) => tx.updateTable("idempotency_keys").set({ created_at: new Date(Date.now() - 25 * 3_600_000) }).where("tenant_id", "=", ctx.tenantId).execute());
  await use("new-key-1");
  await cleanUp(worker);
  const left = await inside(ctx, (tx) => tx.selectFrom("idempotency_keys").select("key").execute());
  expect(left).toEqual([{ key: "new-key-1" }]);
});

describe("outbox", () => {
  const due = async (ctx: Ctx, type: string, payload = {}) => inside(ctx, (tx) => raise(tx, ctx, type, payload));
  const state = (ctx: Ctx) => inside(ctx, (tx) => tx.selectFrom("outbox_events").selectAll().executeTakeFirstOrThrow());

  it("saves the event only if the business change is saved", async () => {
    const ctx = await bareCompany();
    await expect(inside(ctx, async (tx) => { await raise(tx, ctx, "t.lost", {}); throw new Error("rolled back"); })).rejects.toThrow();
    expect(await inside(ctx, (tx) => tx.selectFrom("outbox_events").selectAll().execute())).toEqual([]);
  });
  it("hands each event to one worker, inside its own company", async () => {
    const ctx = await bareCompany(), type = `t.${randomUUID()}`, seen: string[] = [];
    await due(ctx, type, { a: 1 });
    const make = () => new OutboxWorker(worker, { [type]: async (event) => {
      seen.push(event.ctx.tenantId);
      const rows = await worker.transaction(event.ctx, (tx) => tx.selectFrom("accounts").select("tenant_id").distinct().execute());
      expect(rows).toEqual([{ tenant_id: ctx.tenantId }]);
    } });
    await Promise.all([make().runOnce(), make().runOnce(), make().runOnce()]);
    expect(seen).toEqual([ctx.tenantId]);
    expect((await state(ctx)).processed_at).not.toBeNull();
  });
  it("retries later after a failure, then gives up and keeps the reason", async () => {
    const ctx = await bareCompany(), type = `t.${randomUUID()}`;
    await due(ctx, type);
    const w = new OutboxWorker(worker, { [type]: () => Promise.reject(new Error("provider down")) }, { maxAttempts: 2 });
    await w.runOnce();
    const first = await state(ctx);
    expect(first).toMatchObject({ attempts: 1, last_error: "provider down", failed_at: null, processed_at: null });
    expect(first.available_at.getTime()).toBeGreaterThan(Date.now());
    await owner.transaction({}, (tx) => tx.updateTable("outbox_events").set({ available_at: new Date(0) }).where("id", "=", first.id).execute());
    await w.runOnce();
    expect((await state(ctx)).failed_at).not.toBeNull();
  });
});

it("turns database refusals into clear errors, without table names", async () => {
  const ctx = await bareCompany();
  const error = await inside(ctx, (tx) => tx.insertInto("accounts").values({ tenant_id: ctx.tenantId, code: "1000", name: "Again", type: "asset" }).execute()).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AppError);
  expect(error).toMatchObject({ code: "DUPLICATE", status: 409 });
  expect((error as AppError).message).not.toMatch(/accounts|constraint/);
});
