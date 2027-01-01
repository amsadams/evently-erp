create table erp.audit_logs (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  tenant_id uuid not null references erp.tenants (id),
  at timestamptz not null default now(),
  user_id uuid,                                         -- null for system actions
  action text not null,
  entity_type text not null,
  entity_id text,
  before jsonb,
  after jsonb,
  reason text,
  ip text,
  correlation_id text
);
create index on erp.audit_logs (tenant_id, seq desc);
create index on erp.audit_logs (tenant_id, entity_type, entity_id, seq desc);

create table erp.platform_audit_logs (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  user_id uuid,
  action text not null,
  subject_id text,
  details jsonb,
  ip text,
  correlation_id text
);
create index on erp.platform_audit_logs (at desc);
select app.protect_append_only('erp.audit_logs');
select app.protect_append_only('erp.platform_audit_logs');

create table erp.idempotency_keys (
  tenant_id uuid not null references erp.tenants (id),
  key text not null check (length(key) between 8 and 200),
  request_hash text not null,
  status int,
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (tenant_id, key)
);

create table erp.outbox_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references erp.tenants (id),
  type text not null,
  payload jsonb not null,
  correlation_id text,
  created_at timestamptz not null default now(),
  available_at timestamptz not null default now(),      -- moved forward on retry, and while a worker holds it
  attempts int not null default 0,
  processed_at timestamptz,
  failed_at timestamptz,                                -- gave up; needs a person
  last_error text
);
create index outbox_due on erp.outbox_events (available_at) where processed_at is null and failed_at is null;
create index on erp.outbox_events (tenant_id, created_at);

create table erp.files (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references erp.tenants (id),
  owner_type text not null,
  owner_id uuid not null,
  name text not null,
  content_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  storage_path text not null unique,
  status text not null default 'pending' check (status in ('pending', 'checking', 'ready', 'rejected')),
  reject_reason text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  version int not null default 1,
  unique (tenant_id, id)
);
create index on erp.files (tenant_id, owner_type, owner_id);
create trigger touch before update on erp.files for each row execute function app.touch();

create table erp.number_series (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references erp.tenants (id),
  doc_type text not null,
  scope_id uuid,                                        -- GST registration or branch; null for the whole company
  financial_year text not null check (financial_year ~ '^[0-9]{4}-[0-9]{2}$'),
  prefix text not null check (prefix ~ '^[A-Za-z0-9/-]{1,20}$'),
  pad int not null default 4 check (pad between 1 and 10),
  max_length int check (max_length between 1 and 50),   -- a configured rule, never a constant in code
  next_no bigint not null default 1 check (next_no > 0),
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  version int not null default 1,
  unique nulls not distinct (tenant_id, doc_type, scope_id, financial_year)
);
create trigger touch before update on erp.number_series for each row execute function app.touch();

select app.protect_tenant_table(t) from unnest(array[
  'erp.audit_logs', 'erp.idempotency_keys', 'erp.outbox_events', 'erp.files', 'erp.number_series']::regclass[]) t;
alter table erp.platform_audit_logs enable row level security;
alter table erp.platform_audit_logs force row level security;
create policy platform_write on erp.platform_audit_logs to erp_platform using (true) with check (true);
-- The worker finds due events for every company, then handles each one inside that company's own context.
create policy worker_dispatch_read on erp.outbox_events for select to erp_worker using (true);
create policy worker_dispatch_update on erp.outbox_events for update to erp_worker using (true) with check (true);
-- It may also clear keys nobody can use any more, whichever company they belong to.
create policy worker_cleanup_read on erp.idempotency_keys for select to erp_worker using (created_at < now() - interval '24 hours');
create policy worker_cleanup on erp.idempotency_keys for delete to erp_worker using (created_at < now() - interval '24 hours');

grant select, insert on erp.audit_logs to erp_api;
grant insert on erp.audit_logs to erp_platform;
grant select, insert on erp.platform_audit_logs to erp_platform;
grant select, insert, update on erp.idempotency_keys, erp.files, erp.number_series to erp_api;
grant select, insert on erp.outbox_events to erp_api;
grant insert on erp.outbox_events to erp_platform;
grant update on erp.outbox_events to erp_worker;
grant delete on erp.idempotency_keys to erp_api;
