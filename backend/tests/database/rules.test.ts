/** What the database refuses by itself, whatever the application code does. */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { freshDatabase } from "../support/database.js";
import { migrate } from "../../src/database/migrate.js";

const urls = await freshDatabase();
const owner = new pg.Pool({ connectionString: urls.owner, max: 3 });
const api = new pg.Pool({ connectionString: urls.api, max: 4 });
const platform = new pg.Pool({ connectionString: urls.platform, max: 2 });
const worker = new pg.Pool({ connectionString: urls.worker, max: 2 });
afterAll(() => Promise.all([owner, api, platform, worker].map((p) => p.end())));

type Query = (sql: string, args?: unknown[]) => Promise<pg.QueryResult<Record<string, unknown>>>;
async function as<T>(pool: pg.Pool, tenant: string | null, run: (q: Query) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    if (tenant) await c.query("select set_config('app.tenant_id', $1, true)", [tenant]);
    const result = await run((sql, args) => c.query(sql, args));
    await c.query("commit");
    return result;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}

interface Company { id: string; role: string; cash: string; sales: string; period: string }
async function company(): Promise<Company> {
  const t = { id: randomUUID(), role: randomUUID(), cash: randomUUID(), sales: randomUUID(), period: randomUUID() };
  await owner.query("insert into erp.tenants (id, slug, name) values ($1, $2, 'Test')", [t.id, `t-${t.id.slice(0, 8)}`]);
  await owner.query("insert into erp.roles (id, tenant_id, name, rank) values ($1, $2, 'Any', 10)", [t.role, t.id]);
  await owner.query("insert into erp.accounts (id, tenant_id, code, name, type) values ($1, $3, '1000', 'Cash', 'asset'), ($2, $3, '4000', 'Sales', 'income')", [t.cash, t.sales, t.id]);
  await owner.query("insert into erp.accounting_periods (id, tenant_id, starts_on, ends_on) values ($1, $2, '2027-01-01', '2027-01-31')", [t.period, t.id]);
  return t;
}
async function post(q: Query, t: Company, o: { debit?: number; credit?: number; total?: number; lines?: number; date?: string } = {}) {
  const id = randomUUID(), debit = o.debit ?? 500, credit = o.credit ?? 500, date = o.date ?? "2027-01-05";
  await q(`insert into erp.journals (id, tenant_id, period_id, journal_date, posting_key, source_type, narration, total_paise, line_count, content_hash)
           values ($1, $2, $3, $4, $5, 'test', 'Test', $6, $7, 'x')`, [id, t.id, t.period, date, `test:${id}`, o.total ?? debit, o.lines ?? 2]);
  await q(`insert into erp.journal_lines (tenant_id, journal_id, line_no, journal_date, account_id, debit_paise, credit_paise)
           values ($1, $2, 1, $3, $4, $5, 0), ($1, $2, 2, $3, $6, 0, $7)`, [t.id, id, date, t.cash, debit, t.sales, credit]);
  return id;
}

let a: Company, b: Company;
beforeAll(async () => { [a, b] = await Promise.all([company(), company()]); });

describe("every table is protected", () => {
  it("has forced row level security on all of them", async () => {
    const { rows } = await owner.query("select relname from pg_class where relnamespace = 'erp'::regnamespace and relkind in ('r','p') and not (relrowsecurity and relforcerowsecurity)");
    expect(rows).toEqual([]);
  });
  it("has the isolation policy and a tenant-led index wherever there is a tenant_id", async () => {
    const { rows } = await owner.query<{ relname: string }>(`
      select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped
      where c.relnamespace = 'erp'::regnamespace and c.relkind in ('r','p') and not (
        a.attnotnull
        and exists (select from pg_policy p where p.polrelid = c.oid and p.polname = 'tenant_isolation' and p.polwithcheck is not null)
        and exists (select from pg_index i where i.indrelid = c.oid and i.indkey[0] = a.attnum))`);
    expect(rows).toEqual([]);
  });
  it("has an index behind every foreign key", async () => {
    const { rows } = await owner.query(`
      select c.conrelid::regclass::text as tbl, c.conname from pg_constraint c
      where c.contype = 'f' and c.connamespace = 'erp'::regnamespace and not exists (
        select from pg_index i where i.indrelid = c.conrelid and i.indpred is null
          and (i.indkey::int2[])[0:cardinality(c.conkey) - 1] @> c.conkey)`);
    expect(rows).toEqual([]);
  });
  it("gives no application role a way round the policies", async () => {
    const { rows } = await owner.query("select rolname from pg_roles where rolname like 'erp\\_%' and (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb)");
    expect(rows).toEqual([]);
  });
  it("gives Supabase's public roles no access", async () => {
    const { rows } = await owner.query(`select r.rolname, c.relname from pg_roles r, pg_class c where r.rolname in ('anon','authenticated')
      and c.relnamespace = 'erp'::regnamespace and c.relkind = 'r' and has_table_privilege(r.oid, c.oid, 'select, insert, update, delete')`);
    expect(rows).toEqual([]);
    expect((await owner.query("select has_schema_privilege('anon', 'erp', 'usage') as ok")).rows).toEqual([{ ok: false }]);
  });
});

describe("tenant isolation", () => {
  it("shows nothing when no company is set", async () => {
    for (const table of ["roles", "accounts", "tenants", "accounting_periods"]) expect((await as(api, null, (q) => q(`select * from erp.${table}`))).rows).toEqual([]);
  });
  it("shows a company only its own rows", async () => {
    const { rows } = await as(api, a.id, (q) => q("select distinct tenant_id from erp.accounts"));
    expect(rows).toEqual([{ tenant_id: a.id }]);
    expect((await as(api, a.id, (q) => q("select id from erp.roles where id = $1", [b.role]))).rows).toEqual([]);
  });
  it("rejects a row written for another company", async () => {
    await expect(as(api, a.id, (q) => q("insert into erp.roles (tenant_id, name, rank) values ($1, 'Sneaky', 5)", [b.id]))).rejects.toThrow(/row-level security/);
  });
  it("changes nothing when another company's row is updated, and can't move a row out", async () => {
    expect((await as(api, a.id, (q) => q("update erp.accounts set name = 'Hacked' where id = $1", [b.cash]))).rowCount).toBe(0);
    await expect(as(api, a.id, (q) => q("update erp.accounts set tenant_id = $1 where id = $2", [b.id, a.cash]))).rejects.toThrow(/row-level security/);
  });
  it("rejects a reference to another company's record", async () => {
    await expect(as(api, a.id, (q) => q("insert into erp.ledger_mappings (tenant_id, key, account_id) values ($1, 'x', $2)", [a.id, b.cash]))).rejects.toThrow(/foreign key/);
  });
  it("does not carry the company into the connection's next use", async () => {
    const one = new pg.Pool({ connectionString: urls.api, max: 1 });
    await as(one, a.id, (q) => q("select 1"));
    expect((await as(one, null, (q) => q("select * from erp.accounts"))).rows).toEqual([]);
    await one.end();
  });
});

describe("limits on each role", () => {
  it("stops the API changing a company's status or its plan", async () => {
    await expect(as(api, a.id, (q) => q("update erp.tenants set status = 'closed' where id = $1", [a.id]))).rejects.toThrow(/permission denied/);
    await expect(as(api, a.id, (q) => q("update erp.subscriptions set status = 'active'"))).rejects.toThrow(/permission denied/);
  });
  it("gives platform administration no access to a company's books or audit trail", async () => {
    await expect(as(platform, a.id, (q) => q("select * from erp.journals"))).rejects.toThrow(/permission denied/);
    await expect(as(platform, a.id, (q) => q("select * from erp.audit_logs"))).rejects.toThrow(/permission denied/);
    await expect(as(platform, a.id, (q) => q("select * from erp.memberships"))).rejects.toThrow(/permission denied/);
  });
  it("lets the worker see every company's events but not their records", async () => {
    for (const t of [a, b]) await as(api, t.id, (q) => q("insert into erp.outbox_events (tenant_id, type, payload) values ($1, 'test.unused', '{}')", [t.id]));
    const { rows } = await as(worker, null, (q) => q("select distinct tenant_id from erp.outbox_events where type = 'test.unused'"));
    expect(rows.map((r) => r.tenant_id).sort()).toEqual([a.id, b.id].sort());
    expect((await as(worker, null, (q) => q("select * from erp.accounts"))).rows).toEqual([]);
    await owner.query("update erp.outbox_events set processed_at = now() where type = 'test.unused'");
  });
});

describe("posted records", () => {
  it("accepts a balanced journal", async () => {
    const id = await as(api, a.id, (q) => post(q, a));
    expect((await as(api, a.id, (q) => q("select 1 from erp.journal_lines where journal_id = $1", [id]))).rowCount).toBe(2);
  });
  it.each([["unequal sides", { debit: 500, credit: 400 }], ["a wrong total", { total: 900 }], ["a wrong line count", { lines: 3 }]])("rejects %s at commit", async (_, o) => {
    await expect(as(api, a.id, (q) => post(q, a, o))).rejects.toThrow(/does not balance/);
  });
  it("rejects balanced lines added later", async () => {
    const id = await as(api, a.id, (q) => post(q, a));
    await expect(as(api, a.id, (q) => q(`insert into erp.journal_lines (tenant_id, journal_id, line_no, journal_date, account_id, debit_paise, credit_paise)
      values ($1, $2, 3, '2027-01-05', $3, 100, 0), ($1, $2, 4, '2027-01-05', $4, 0, 100)`, [a.id, id, a.cash, a.sales]))).rejects.toThrow(/does not balance/);
  });
  it("rejects a date outside the period", async () => {
    await expect(as(api, a.id, (q) => post(q, a, { date: "2027-02-01" }))).rejects.toThrow(/outside its period/);
  });
  it("rejects posting into a locked period", async () => {
    const t = await company();
    await owner.query("update erp.accounting_periods set status = 'locked' where id = $1", [t.period]);
    await expect(as(api, t.id, (q) => post(q, t))).rejects.toThrow(/period is locked/);
  });
  it("can't be edited or deleted, even by the table owner", async () => {
    await as(api, a.id, (q) => post(q, a));
    await owner.query("insert into erp.audit_logs (tenant_id, action, entity_type) values ($1, 'test', 'test')", [a.id]);
    for (const table of ["journals", "journal_lines", "audit_logs"]) {
      await expect(as(api, a.id, (q) => q(`delete from erp.${table}`))).rejects.toThrow(/permission denied/);
      await expect(owner.query(`delete from erp.${table}`)).rejects.toThrow(/append-only/);
      await expect(owner.query(`update erp.${table} set tenant_id = tenant_id`)).rejects.toThrow(/append-only/);
      await expect(owner.query(`truncate erp.${table} cascade`)).rejects.toThrow(/append-only/);
    }
  });
});

it("runs migrations again without changing anything", async () => {
  const lines: string[] = [];
  await migrate(urls.owner, (l) => lines.push(l));
  expect(lines).toEqual([]);
});
