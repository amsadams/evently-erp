-- Business tables live in "erp", not "public": Supabase's data API exposes "public" by default,
-- and the browser must only ever reach data through the Express API.
create schema if not exists app;
create schema if not exists erp;
revoke all on schema app, erp from public;

-- Login roles without a password. "npm run db:migrate" sets the passwords from the environment.
do $$
begin
  if not exists (select from pg_roles where rolname = 'erp_api') then create role erp_api login; end if;
  if not exists (select from pg_roles where rolname = 'erp_platform') then create role erp_platform login; end if;
  if not exists (select from pg_roles where rolname = 'erp_worker') then create role erp_worker login inherit; end if;
end $$;
grant erp_api to erp_worker;
-- Set on the roles, because a connection pooler may not pass start-up options on.
alter role erp_api set statement_timeout = '30s';
alter role erp_api set idle_in_transaction_session_timeout = '30s';
alter role erp_platform set statement_timeout = '30s';
alter role erp_platform set idle_in_transaction_session_timeout = '30s';
alter role erp_worker set statement_timeout = '60s';
alter role erp_worker set idle_in_transaction_session_timeout = '60s';
grant usage on schema app, erp to erp_api, erp_platform;

-- Context set for one transaction by src/database/context.ts. Unset means null, and null matches no row.
create function app.tenant_id() returns uuid language sql stable
as $$ select nullif(current_setting('app.tenant_id', true), '')::uuid $$;
create function app.user_id() returns uuid language sql stable
as $$ select nullif(current_setting('app.user_id', true), '')::uuid $$;
-- Hash of an invitation token the caller has proved they hold.
create function app.token_hash() returns text language sql stable
as $$ select nullif(current_setting('app.token_hash', true), '') $$;

create function app.touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end $$;

create function app.reject_change() returns trigger language plpgsql as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = 'EV001';
end $$;

-- Every tenant table calls this, so none can be created with only part of the protection.
create function app.protect_tenant_table(target regclass) returns void language plpgsql as $$
begin
  execute format('alter table %s enable row level security', target);
  execute format('alter table %s force row level security', target);
  execute format(
    'create policy tenant_isolation on %s to erp_api, erp_platform
       using (tenant_id = (select app.tenant_id()))
       with check (tenant_id = (select app.tenant_id()))', target);
end $$;

create function app.protect_append_only(target regclass) returns void language plpgsql as $$
begin
  execute format('create trigger append_only before update or delete on %s for each row execute function app.reject_change()', target);
  execute format('create trigger append_only_truncate before truncate on %s for each statement execute function app.reject_change()', target);
end $$;

revoke execute on all functions in schema app from public;
grant execute on function app.tenant_id(), app.user_id(), app.token_hash() to erp_api, erp_platform;
