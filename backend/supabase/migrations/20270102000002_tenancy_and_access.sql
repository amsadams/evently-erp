create table erp.plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  max_users int check (max_users > 0),                  -- null means no limit
  max_storage_bytes bigint check (max_storage_bytes > 0),
  modules text[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 1
);
create trigger touch before update on erp.plans for each row execute function app.touch();

create table erp.tenants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]([a-z0-9-]{1,48})[a-z0-9]$'),
  name text not null,
  legal_name text,
  email text,
  phone text,
  address text,
  state_code text check (state_code ~ '^[0-9]{2}$'),
  status text not null default 'active' check (status in ('active', 'suspended', 'closed')),
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  version int not null default 1
);
create trigger touch before update on erp.tenants for each row execute function app.touch();

create table erp.subscriptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null unique references erp.tenants (id),
  plan_id uuid not null references erp.plans (id),
  status text not null check (status in ('trial', 'active', 'past_due', 'cancelled')),
  trial_ends_on date,
  current_period_end date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 1,
  check (status <> 'trial' or trial_ends_on is not null)
);
create index on erp.subscriptions (plan_id);
create trigger touch before update on erp.subscriptions for each row execute function app.touch();

-- One per Supabase auth user. No foreign key to auth.users, so the schema also runs on plain PostgreSQL.
create table erp.profiles (
  id uuid primary key,
  email text not null unique check (email = lower(email)),
  full_name text not null,
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 1
);
create trigger touch before update on erp.profiles for each row execute function app.touch();

create table erp.roles (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references erp.tenants (id),
  key text,                                             -- set on system roles only
  name text not null,
  description text not null default '',
  rank int not null check (rank between 1 and 100),
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  version int not null default 1,
  unique (tenant_id, id),
  unique (tenant_id, key),
  check (is_system = (key is not null))
);
create unique index on erp.roles (tenant_id, lower(name));
create trigger touch before update on erp.roles for each row execute function app.touch();

create table erp.role_permissions (
  tenant_id uuid not null,
  role_id uuid not null,
  permission text not null,
  primary key (tenant_id, role_id, permission),
  foreign key (tenant_id, role_id) references erp.roles (tenant_id, id) on delete cascade
);

create table erp.memberships (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references erp.tenants (id),
  user_id uuid not null references erp.profiles (id),
  role_id uuid not null,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  version int not null default 1,
  unique (tenant_id, id),
  unique (tenant_id, user_id),
  foreign key (tenant_id, role_id) references erp.roles (tenant_id, id)
);
create index on erp.memberships (user_id);
create index on erp.memberships (tenant_id, role_id);
create trigger touch before update on erp.memberships for each row execute function app.touch();

create table erp.invitations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references erp.tenants (id),
  email text not null check (email = lower(email)),
  full_name text not null,
  role_id uuid,                                         -- cleared when a role is deleted after the invitation was used or withdrawn
  token_hash text not null unique,                      -- the token itself is never stored
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (tenant_id, id),
  check (role_id is not null or accepted_at is not null or revoked_at is not null),
  foreign key (tenant_id, role_id) references erp.roles (tenant_id, id) on delete set null (role_id)
);
create unique index invitations_one_open on erp.invitations (tenant_id, email) where accepted_at is null and revoked_at is null;
create index on erp.invitations (tenant_id, role_id);

create table erp.tenant_modules (
  tenant_id uuid not null references erp.tenants (id),
  module_key text not null,
  enabled boolean not null,
  reason text,
  changed_by uuid,
  changed_at timestamptz not null default now(),
  primary key (tenant_id, module_key)
);

create table erp.tenant_settings (
  tenant_id uuid not null references erp.tenants (id),
  group_key text not null,
  value jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  version int not null default 1,
  primary key (tenant_id, group_key)
);
create trigger touch before update on erp.tenant_settings for each row execute function app.touch();

create table erp.user_preferences (
  tenant_id uuid not null references erp.tenants (id),
  user_id uuid not null references erp.profiles (id),
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);
create index on erp.user_preferences (user_id);

-- A token is accepted only while its session row exists here and is not revoked.
create table erp.user_sessions (
  id uuid primary key,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  ip text,
  user_agent text
);
create index on erp.user_sessions (user_id, created_at desc);

create table erp.login_attempts (
  email_hash text primary key,
  failures int not null default 0,
  last_failed_at timestamptz not null default now(),
  locked_until timestamptz
);

create table erp.platform_admins (
  user_id uuid primary key,
  created_at timestamptz not null default now()
);

select app.protect_tenant_table(t) from unnest(array[
  'erp.subscriptions', 'erp.roles', 'erp.role_permissions', 'erp.memberships', 'erp.invitations',
  'erp.tenant_modules', 'erp.tenant_settings', 'erp.user_preferences']::regclass[]) t;

alter table erp.plans enable row level security;
alter table erp.tenants enable row level security;
alter table erp.profiles enable row level security;
alter table erp.user_sessions enable row level security;
alter table erp.login_attempts enable row level security;
alter table erp.platform_admins enable row level security;
alter table erp.plans force row level security;
alter table erp.tenants force row level security;
alter table erp.profiles force row level security;
alter table erp.user_sessions force row level security;
alter table erp.login_attempts force row level security;
alter table erp.platform_admins force row level security;

-- Memberships are read before the tenant is known, so a person may also see their own.
create policy own_memberships on erp.memberships for select to erp_api using (user_id = (select app.user_id()));
-- An invitation is looked up by its token, also before the tenant is known.
create policy by_token on erp.invitations for select to erp_api using (token_hash = (select app.token_hash()));

create policy current_tenant on erp.tenants to erp_api
  using (id = (select app.tenant_id())) with check (id = (select app.tenant_id()));
create policy own_tenants on erp.tenants for select to erp_api
  using (exists (select from erp.memberships m where m.tenant_id = tenants.id and m.user_id = (select app.user_id())));
create policy platform_all on erp.tenants to erp_platform using (true) with check (true);

create policy own_plan on erp.plans for select to erp_api
  using (exists (select from erp.subscriptions s where s.plan_id = plans.id and s.tenant_id = (select app.tenant_id())));
create policy platform_all on erp.plans to erp_platform using (true) with check (true);
create policy platform_all on erp.subscriptions to erp_platform using (true) with check (true);

create policy own_profile on erp.profiles to erp_api
  using (id = (select app.user_id())) with check (id = (select app.user_id()));
create policy colleagues on erp.profiles for select to erp_api
  using (exists (select from erp.memberships m where m.user_id = profiles.id and m.tenant_id = (select app.tenant_id())));

create policy own_sessions on erp.user_sessions to erp_api
  using (user_id = (select app.user_id())) with check (user_id = (select app.user_id()));
create policy sign_in on erp.login_attempts to erp_api using (true) with check (true);
create policy is_admin on erp.platform_admins for select to erp_platform using (user_id = (select app.user_id()));
create policy own_sessions_platform on erp.user_sessions for select to erp_platform using (user_id = (select app.user_id()));

-- The API may edit a company's details but never its status, slug, plan or subscription.
grant select on erp.tenants, erp.plans, erp.subscriptions to erp_api;
grant update (name, legal_name, email, phone, address, state_code, updated_by) on erp.tenants to erp_api;
grant select, insert, update on erp.profiles, erp.memberships, erp.invitations, erp.tenant_modules, erp.tenant_settings,
  erp.user_preferences, erp.user_sessions to erp_api;
grant select, insert, update, delete on erp.roles, erp.role_permissions, erp.login_attempts to erp_api;

-- Platform administration sets a company up, and has no grant on its business tables.
grant select, insert, update on erp.tenants, erp.plans, erp.subscriptions to erp_platform;
grant select, insert on erp.roles, erp.role_permissions, erp.invitations, erp.tenant_modules to erp_platform;
grant select on erp.platform_admins, erp.user_sessions to erp_platform;
