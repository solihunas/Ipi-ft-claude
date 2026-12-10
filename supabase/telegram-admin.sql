-- Telegram callbacks authenticate with a webhook secret plus the existing private admin chat/user ID.
create table ipi_payment_private.telegram_updates(update_id bigint primary key,state text not null default 'processing'check(state in('processing','done')),updated_at timestamptz not null default now());
create table ipi_payment_private.telegram_intents(id uuid primary key default gen_random_uuid(),order_id uuid not null references ipi_payment_private.orders(order_id),action text not null check(action in('approve','approve_send','reject','retry_email')),order_version integer not null,admin_id text not null,chat_id text not null,source_message_id bigint not null,state text not null default 'pending'check(state in('pending','done','cancelled')),expires_at timestamptz not null default now()+interval '5 minutes');
create index on ipi_payment_private.telegram_intents(expires_at);
alter table ipi_payment_private.telegram_updates enable row level security;
alter table ipi_payment_private.telegram_intents enable row level security;
revoke all on ipi_payment_private.telegram_updates,ipi_payment_private.telegram_intents from public,anon,authenticated;
grant select,insert,update,delete on ipi_payment_private.telegram_updates,ipi_payment_private.telegram_intents to service_role;
do $$begin
 if not exists(select 1 from vault.secrets where name='ipi_shop_telegram_webhook_secret')then perform vault.create_secret(replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-',''),'ipi_shop_telegram_webhook_secret','Telegram callbacks for IPI private admin only');end if;
end $$;
create function public.ipi_tg_config()returns jsonb language sql stable security invoker set search_path='' as $$
 select public.ipi_shop_config()||jsonb_build_object('webhook_secret',(select decrypted_secret from vault.decrypted_secrets where name='ipi_shop_telegram_webhook_secret'));
$$;
create function public.ipi_tg_update(p_update bigint,p_done boolean default false)returns text language plpgsql security invoker set search_path='' as $$
declare s ipi_payment_private.telegram_updates;begin
 if p_done then update ipi_payment_private.telegram_updates set state='done',updated_at=now()where update_id=p_update;return 'done';end if;
 delete from ipi_payment_private.telegram_updates where updated_at<now()-interval '7 days';
 insert into ipi_payment_private.telegram_updates(update_id)values(p_update)on conflict do nothing;
 if found then return 'reserved';end if;
 select * into s from ipi_payment_private.telegram_updates where update_id=p_update for update;
 if s.state='done'then return 'done';end if;
 if s.updated_at>now()-interval '2 minutes'then return 'busy';end if;
 update ipi_payment_private.telegram_updates set updated_at=now()where update_id=p_update;return 'reserved';
end $$;
create function public.ipi_tg_orders()returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(x),'[]')from(select order_id,product_name,customer_name,contact,expected_amount,currency,payment_status,version,is_test,delivered_at from ipi_payment_private.orders where payment_status='pending'or(payment_status='paid'and delivered_at is null)order by submitted_at desc limit 5)x;
$$;
create function public.ipi_tg_intent(p_id uuid,p_action text,p_admin text,p_chat text,p_message bigint)returns jsonb language plpgsql security invoker set search_path='' as $$
declare o ipi_payment_private.orders;c text;v_id uuid;begin
 c:=public.ipi_shop_config()->>'ipi_shop_telegram_chat';
 if c is null or c!~'^[1-9][0-9]*$'or p_chat is distinct from c or p_admin is distinct from c then return jsonb_build_object('error','forbidden');end if;
 select * into o from ipi_payment_private.orders where order_id=p_id;
 if not found then return jsonb_build_object('error','missing');end if;
 if(p_action in('approve','approve_send','reject')and o.payment_status<>'pending')or(p_action='retry_email'and(o.payment_status<>'paid'or o.delivered_at is not null))or p_action not in('approve','approve_send','reject','retry_email')then return jsonb_build_object('error','state');end if;
 delete from ipi_payment_private.telegram_intents where expires_at<now()-interval '1 day';
 if(select count(*)from ipi_payment_private.telegram_intents where expires_at>now())>=100 then return jsonb_build_object('error','limited');end if;
 insert into ipi_payment_private.telegram_intents(order_id,action,order_version,admin_id,chat_id,source_message_id)values(p_id,p_action,o.version,p_admin,p_chat,p_message)returning id into v_id;
 return jsonb_build_object('id',v_id,'order',to_jsonb(o));
end $$;
create function public.ipi_tg_confirm(p_id uuid,p_admin text,p_chat text,p_cancel boolean default false)returns jsonb language plpgsql security invoker set search_path='' as $$
declare t ipi_payment_private.telegram_intents;o ipi_payment_private.orders;r jsonb;c text;v_result text;begin
 c:=public.ipi_shop_config()->>'ipi_shop_telegram_chat';
 if c is null or c!~'^[1-9][0-9]*$'or p_chat is distinct from c or p_admin is distinct from c then return jsonb_build_object('error','forbidden');end if;
 select * into t from ipi_payment_private.telegram_intents where id=p_id;
 if not found then return jsonb_build_object('error','expired');end if;
 select * into o from ipi_payment_private.orders where order_id=t.order_id for update;
 select * into t from ipi_payment_private.telegram_intents where id=p_id for update;
 if t.admin_id<>p_admin or t.chat_id<>p_chat then return jsonb_build_object('error','forbidden');end if;
 if t.expires_at<=now()then return jsonb_build_object('error','expired');end if;
 if t.state='cancelled'then return jsonb_build_object('state','cancelled');end if;
 if t.state='done'then
 if t.action in('approve_send','retry_email')and o.payment_status='paid'and not p_cancel then return jsonb_build_object('state','email','order',to_jsonb(o),'source_message_id',t.source_message_id);end if;
 return jsonb_build_object('state','already','order',to_jsonb(o),'source_message_id',t.source_message_id);
 end if;
 if p_cancel then update ipi_payment_private.telegram_intents set state='cancelled'where id=p_id;return jsonb_build_object('state','cancelled');end if;
 if o.version<>t.order_version then return jsonb_build_object('error','conflict');end if;
 if t.action in('approve_send','retry_email')then
 r:=public.ipi_mail_prepare(o.order_id,o.version,t.action='approve_send',case when t.action='approve_send'then o.expected_amount else null end);
 if r?'error'then return r;end if;
 else
 v_result:=public.ipi_shop_admin_update(o.order_id,o.version,case when t.action='approve'then 'approve'else 'reject'end,case when t.action='approve'then o.expected_amount else null end,null);
 if v_result<>'ok'then return jsonb_build_object('error',v_result);end if;
 end if;
 update ipi_payment_private.telegram_intents set state='done'where id=p_id;
 insert into ipi_payment_private.order_audit(order_id,action,detail)values(o.order_id,'telegram_confirm',jsonb_build_object('change',t.action));
 select * into o from ipi_payment_private.orders where order_id=t.order_id;
 return jsonb_build_object('state',case when t.action in('approve_send','retry_email')then 'email'else 'updated'end,'order',to_jsonb(o),'source_message_id',t.source_message_id);
end $$;
do $$declare r record;begin
 for r in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'and p.proname in('ipi_tg_config','ipi_tg_update','ipi_tg_orders','ipi_tg_intent','ipi_tg_confirm')loop
 execute format('revoke all on function %s from public,anon,authenticated',r.signature);execute format('grant execute on function %s to service_role',r.signature);
 end loop;
end $$;
