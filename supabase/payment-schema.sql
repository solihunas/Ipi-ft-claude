-- Private application objects: never expose this schema in the Data API.
create schema if not exists ipi_payment_private;
revoke all on schema ipi_payment_private from public, anon, authenticated;
grant usage on schema ipi_payment_private to service_role;

create view ipi_payment_private.telegram_config with (security_barrier = true) as
select name, decrypted_secret as value from vault.decrypted_secrets
where name in ('ipi_shop_telegram_token', 'ipi_shop_telegram_chat');
revoke all on ipi_payment_private.telegram_config from public, anon, authenticated;
grant select on ipi_payment_private.telegram_config to service_role;

create table ipi_payment_private.requests (
 order_id uuid primary key, payload_hash text not null, ip_hash text not null,
 state text not null check(state in ('processing','sent','failed','unknown')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table ipi_payment_private.requests enable row level security;
revoke all on ipi_payment_private.requests from public, anon, authenticated;
grant select, insert, update, delete on ipi_payment_private.requests to service_role;
create index on ipi_payment_private.requests (created_at);
create index on ipi_payment_private.requests (ip_hash, created_at);

create function public.ipi_shop_config() returns jsonb
language sql stable security invoker set search_path = '' as $$
 select jsonb_object_agg(name,value) from ipi_payment_private.telegram_config;
$$;
revoke all on function public.ipi_shop_config() from public, anon, authenticated;
grant execute on function public.ipi_shop_config() to service_role;

create function public.ipi_shop_reserve(p_order_id uuid, p_payload_hash text, p_ip_hash text)
returns text language plpgsql security invoker set search_path = '' as $$
declare r ipi_payment_private.requests; n integer;
begin
 perform pg_advisory_xact_lock(741905033);
 select * into r from ipi_payment_private.requests where order_id=p_order_id;
 if found then
   if r.payload_hash <> p_payload_hash then return 'conflict'; end if;
   -- A timeout may occur after Telegram accepts the document: never blindly resend.
   if r.state <> 'failed' then return r.state; end if;
   if r.updated_at > now()-interval '1 minute' then return 'limited'; end if;
 end if;
 select count(*) into n from ipi_payment_private.requests
 where ip_hash=p_ip_hash and updated_at>now()-interval '15 minutes';
 if n>=5 then return 'limited'; end if;
 select count(*) into n from ipi_payment_private.requests where updated_at>now()-interval '1 hour';
 if n>=60 then return 'limited'; end if;
 insert into ipi_payment_private.requests(order_id,payload_hash,ip_hash,state)
 values(p_order_id,p_payload_hash,p_ip_hash,'processing')
 on conflict(order_id) do update set state='processing',updated_at=now();
 return 'reserved';
end $$;
revoke all on function public.ipi_shop_reserve(uuid,text,text) from public, anon, authenticated;
grant execute on function public.ipi_shop_reserve(uuid,text,text) to service_role;

create function public.ipi_shop_finish(p_order_id uuid, p_state text) returns void
language sql security invoker set search_path = '' as $$
 update ipi_payment_private.requests set state=p_state,updated_at=now()
 where order_id=p_order_id and state='processing';
$$;
revoke all on function public.ipi_shop_finish(uuid,text) from public, anon, authenticated;
grant execute on function public.ipi_shop_finish(uuid,text) to service_role;
