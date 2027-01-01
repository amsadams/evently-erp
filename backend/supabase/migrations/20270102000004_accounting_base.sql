create table erp.accounts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references erp.tenants (id),
  code text not null,
  name text not null,
  type text not null check (type in ('asset', 'liability', 'equity', 'income', 'expense')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  version int not null default 1,
  unique (tenant_id, id),
  unique (tenant_id, code)
);
create trigger touch before update on erp.accounts for each row execute function app.touch();

create table erp.ledger_mappings (
  tenant_id uuid not null references erp.tenants (id),
  key text not null,
  account_id uuid not null,
  primary key (tenant_id, key),
  foreign key (tenant_id, account_id) references erp.accounts (tenant_id, id)
);
create index on erp.ledger_mappings (tenant_id, account_id);

create table erp.accounting_periods (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references erp.tenants (id),
  starts_on date not null,
  ends_on date not null,
  status text not null default 'open' check (status in ('open', 'soft_closed', 'locked')),
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  version int not null default 1,
  unique (tenant_id, id),
  unique (tenant_id, starts_on),
  check (starts_on = date_trunc('month', starts_on)::date and ends_on = (starts_on + interval '1 month' - interval '1 day')::date)
);
create trigger touch before update on erp.accounting_periods for each row execute function app.touch();

-- The header carries the total and line count, so lines can't be added to a journal after it is posted.
create table erp.journals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references erp.tenants (id),
  period_id uuid not null,
  journal_date date not null,
  posting_key text not null,
  source_type text not null,
  source_id uuid,
  narration text not null,
  total_paise bigint not null check (total_paise > 0),
  line_count int not null check (line_count >= 2),
  content_hash text not null,
  reverses_journal_id uuid,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (tenant_id, id),
  unique (tenant_id, posting_key),                      -- posting the same event twice posts once
  unique (tenant_id, reverses_journal_id),              -- a journal is reversed at most once
  foreign key (tenant_id, period_id) references erp.accounting_periods (tenant_id, id),
  foreign key (tenant_id, reverses_journal_id) references erp.journals (tenant_id, id)
);
create index on erp.journals (tenant_id, period_id);
create index on erp.journals (tenant_id, journal_date desc);
create index on erp.journals (tenant_id, source_type, source_id);

create table erp.journal_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references erp.tenants (id),
  journal_id uuid not null,
  line_no int not null,
  journal_date date not null,
  account_id uuid not null,
  debit_paise bigint not null default 0,
  credit_paise bigint not null default 0,
  party_type text check (party_type in ('customer', 'vendor', 'employee')),
  party_id uuid,
  event_id uuid,
  memo text,
  unique (tenant_id, journal_id, line_no),
  check ((debit_paise > 0 and credit_paise = 0) or (credit_paise > 0 and debit_paise = 0)),
  check ((party_type is null) = (party_id is null)),
  foreign key (tenant_id, journal_id) references erp.journals (tenant_id, id),
  foreign key (tenant_id, account_id) references erp.accounts (tenant_id, id)
);
create index on erp.journal_lines (tenant_id, account_id, journal_date);
create index on erp.journal_lines (tenant_id, party_type, party_id, journal_date) where party_id is not null;
create index on erp.journal_lines (tenant_id, event_id) where event_id is not null;

-- "for share" makes a posting and a period lock wait for each other, so neither can slip past.
create function app.check_journal_period() returns trigger language plpgsql as $$
declare p record;
begin
  select status, starts_on, ends_on into p from erp.accounting_periods
    where tenant_id = new.tenant_id and id = new.period_id for share;
  if not found or new.journal_date not between p.starts_on and p.ends_on then
    raise exception 'journal date is outside its period' using errcode = 'EV002';
  end if;
  if p.status = 'locked' then raise exception 'accounting period is locked' using errcode = 'EV003'; end if;
  return new;
end $$;
create trigger check_period before insert on erp.journals for each row execute function app.check_journal_period();

create function app.check_journal_balance() returns trigger language plpgsql as $$
declare j record; t record; target uuid := case when tg_table_name = 'journals' then new.id else (to_jsonb(new) ->> 'journal_id')::uuid end;
begin
  select total_paise, line_count, journal_date into j from erp.journals where tenant_id = new.tenant_id and id = target;
  select coalesce(sum(debit_paise), 0) d, coalesce(sum(credit_paise), 0) c, count(*) n,
         coalesce(bool_and(journal_date = j.journal_date), false) same_date
    into t from erp.journal_lines where tenant_id = new.tenant_id and journal_id = target;
  if t.d <> t.c or t.d <> j.total_paise or t.n <> j.line_count or not t.same_date or j.total_paise is null then
    raise exception 'journal does not balance' using errcode = 'EV004';
  end if;
  return null;
end $$;
-- Checked at commit, once the header and every line are in place.
create constraint trigger check_balance after insert on erp.journals
  deferrable initially deferred for each row execute function app.check_journal_balance();
create constraint trigger check_balance after insert on erp.journal_lines
  deferrable initially deferred for each row execute function app.check_journal_balance();

select app.protect_append_only('erp.journals');
select app.protect_append_only('erp.journal_lines');
select app.protect_tenant_table(t) from unnest(array[
  'erp.accounts', 'erp.ledger_mappings', 'erp.accounting_periods', 'erp.journals', 'erp.journal_lines']::regclass[]) t;

grant select, insert, update on erp.accounts, erp.ledger_mappings, erp.accounting_periods to erp_api;
grant select, insert on erp.journals, erp.journal_lines to erp_api;
-- Setting up a company creates its starting chart of accounts.
grant select, insert on erp.accounts, erp.ledger_mappings to erp_platform;
revoke execute on all functions in schema app from public;
