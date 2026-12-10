-- Private delivery content and credentials are never included in public AI context.
create table ipi_payment_private.mail_settings(id boolean primary key default true check(id),enabled boolean not null default false,reply_to text not null default '',version integer not null default 1);
insert into ipi_payment_private.mail_settings(id)values(true);
create table ipi_payment_private.mail_templates(product_id text primary key,subject text not null default 'Your {product_name} — IPI Digital' check(length(subject) between 1 and 180 and subject!~ E'[\r\n]'),body text not null default '' check(length(body)<=5000),enabled boolean not null default false,version integer not null default 1,updated_at timestamptz not null default now());
insert into ipi_payment_private.mail_templates(product_id)select unnest(array['1','2','3','4a','4b','5','6']);
create table ipi_payment_private.mail_jobs(order_id uuid primary key references ipi_payment_private.orders(order_id),id uuid not null unique default gen_random_uuid(),payload jsonb not null,state text not null default 'prepared' check(state in('prepared','sending','accepted','failed','unknown')),attempts integer not null default 0,first_attempt_at timestamptz,last_attempt_at timestamptz,lease uuid,provider_id text,message text not null default '',created_at timestamptz not null default now());
alter table ipi_payment_private.mail_settings enable row level security;
alter table ipi_payment_private.mail_templates enable row level security;
alter table ipi_payment_private.mail_jobs enable row level security;
revoke all on ipi_payment_private.mail_settings,ipi_payment_private.mail_templates,ipi_payment_private.mail_jobs from public,anon,authenticated;
grant select,insert,update on ipi_payment_private.mail_settings,ipi_payment_private.mail_templates,ipi_payment_private.mail_jobs to service_role;
create function public.ipi_mail_admin(p_action text,p_data jsonb default '{}')returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_key uuid;begin
 if p_action='get' then return jsonb_build_object('settings',(select to_jsonb(s)from ipi_payment_private.mail_settings s where id),'key_configured',exists(select 1 from vault.secrets where name='ipi_shop_resend_key'),'templates',(select jsonb_agg(t order by product_id)from ipi_payment_private.mail_templates t));
 elsif p_action='key' then
 if (p_data->>'key')!~'^re_[A-Za-z0-9_-]{16,200}$'then raise exception 'invalid_key';end if;
 perform pg_advisory_xact_lock(741905050);
 select id into v_key from vault.secrets where name='ipi_shop_resend_key';
 if v_key is null then perform vault.create_secret(p_data->>'key','ipi_shop_resend_key','IPI order fulfillment only');else perform vault.update_secret(v_key,p_data->>'key','ipi_shop_resend_key','IPI order fulfillment only');end if;
 elsif p_action='settings' then
 update ipi_payment_private.mail_settings set enabled=(p_data->>'enabled')::boolean,reply_to=p_data->>'reply_to',version=version+1 where id and version=(p_data->>'version')::integer;
 if not found then return jsonb_build_object('conflict',true);end if;
 elsif p_action='template' then
 update ipi_payment_private.mail_templates set subject=p_data->>'subject',body=p_data->>'body',enabled=(p_data->>'enabled')::boolean,version=version+1,updated_at=now() where product_id=p_data->>'product_id' and version=(p_data->>'version')::integer;
 if not found then return jsonb_build_object('conflict',true);end if;
 else raise exception 'invalid_action';end if;
 return jsonb_build_object('saved',true);
end $$;
create function public.ipi_mail_secret()returns text language sql stable security invoker set search_path='' as $$select decrypted_secret from vault.decrypted_secrets where name='ipi_shop_resend_key'$$;
-- Preparation and payment approval commit atomically, before any external email request.
create function public.ipi_mail_prepare(p_id uuid,p_version integer,p_approve boolean default false,p_amount numeric default null)returns jsonb language plpgsql security invoker set search_path='' as $$
declare o ipi_payment_private.orders;t ipi_payment_private.mail_templates;s ipi_payment_private.mail_settings;j ipi_payment_private.mail_jobs;v_result text;v_subject text;v_body text;v_payload jsonb;begin
 select * into o from ipi_payment_private.orders where order_id=p_id for update;
 if not found then return jsonb_build_object('error','missing');end if;
 select * into j from ipi_payment_private.mail_jobs where order_id=p_id;
 if j.state='accepted' then return jsonb_build_object('state','accepted','provider_id',j.provider_id);end if;
 if o.version<>p_version then return jsonb_build_object('error','conflict');end if;
 if (p_approve and o.payment_status<>'pending')or(not p_approve and o.payment_status<>'paid')then return jsonb_build_object('error','invalid');end if;
 if not p_approve and j.order_id is null and o.delivered_at is not null then return jsonb_build_object('error','delivered_manually');end if;
 if o.contact!~'^[^[:space:]@<>;,]+@[^[:space:]@<>;,]+\.[^[:space:]@<>;,]+$'then return jsonb_build_object('error','email_required');end if;
 select * into s from ipi_payment_private.mail_settings where id;
 if not s.enabled or not exists(select 1 from vault.secrets where name='ipi_shop_resend_key')then return jsonb_build_object('error','not_configured');end if;
 if j.order_id is null then
 select * into t from ipi_payment_private.mail_templates where product_id=o.product_id;
 if not found or not t.enabled or length(trim(t.body))<3 then return jsonb_build_object('error','template_required');end if;
 v_subject:=replace(replace(replace(t.subject,'{customer_name}',o.customer_name),'{product_name}',o.product_name),'{order_id}',o.order_id::text);
 v_subject:=replace(replace(v_subject,chr(10),' '),chr(13),' ');
 v_body:=replace(replace(replace(t.body,'{customer_name}',o.customer_name),'{product_name}',o.product_name),'{order_id}',o.order_id::text);
 v_payload:=jsonb_build_object('from','IPI Digital <orders@ipi-digital.com>','to',jsonb_build_array(o.contact),'subject',v_subject,'text',v_body);
 if s.reply_to<>''then v_payload:=v_payload||jsonb_build_object('reply_to',s.reply_to);end if;
 insert into ipi_payment_private.mail_jobs(order_id,payload)values(p_id,v_payload);
 end if;
 if p_approve then
 v_result:=public.ipi_shop_admin_update(p_id,p_version,'approve',p_amount,null);
 if v_result<>'ok'then raise exception 'approval_failed';end if;
 end if;
 return jsonb_build_object('state','prepared');
end $$;
-- One active sender per order. Ambiguous outcomes cannot be retried after the provider's 24h idempotency window.
create function public.ipi_mail_claim(p_id uuid)returns jsonb language plpgsql security invoker set search_path='' as $$
declare o ipi_payment_private.orders;j ipi_payment_private.mail_jobs;v_lease uuid;begin
 select * into o from ipi_payment_private.orders where order_id=p_id for update;
 if not found or o.payment_status<>'paid'then return jsonb_build_object('error','invalid');end if;
 if not exists(select 1 from ipi_payment_private.mail_settings where id and enabled)then return jsonb_build_object('error','not_configured');end if;
 select * into j from ipi_payment_private.mail_jobs where order_id=p_id for update;
 if not found then return jsonb_build_object('error','missing');end if;
 if j.state='accepted'then return jsonb_build_object('state','accepted','provider_id',j.provider_id);end if;
 if j.state='sending'and j.last_attempt_at>now()-interval '2 minutes'then return jsonb_build_object('state','busy');end if;
 if j.state in('sending','unknown')and j.first_attempt_at<now()-interval '23 hours'then return jsonb_build_object('error','review_required');end if;
 if j.last_attempt_at>now()-interval '20 seconds'then return jsonb_build_object('state','busy');end if;
 v_lease:=gen_random_uuid();
 update ipi_payment_private.mail_jobs set state='sending',lease=v_lease,attempts=attempts+1,first_attempt_at=case when state='failed'then now()else coalesce(first_attempt_at,now())end,last_attempt_at=now(),message=''where order_id=p_id;
 return jsonb_build_object('state','claimed','id',j.id,'lease',v_lease,'payload',j.payload);
end $$;
create function public.ipi_mail_finish(p_id uuid,p_lease uuid,p_state text,p_provider text default '',p_message text default '')returns void language plpgsql security invoker set search_path='' as $$
begin
 if p_state not in('accepted','failed','unknown')then raise exception 'invalid_state';end if;
 -- Match lock order with prepare/claim/payment updates.
 perform 1 from ipi_payment_private.orders where order_id=p_id for update;
 update ipi_payment_private.mail_jobs set state=p_state,provider_id=nullif(left(p_provider,100),''),message=left(p_message,300) where order_id=p_id and lease=p_lease and state='sending';
 if not found then return;end if;
 if p_state='accepted'then update ipi_payment_private.orders set delivered_at=coalesce(delivered_at,now()),version=version+1 where order_id=p_id;end if;
 insert into ipi_payment_private.order_audit(order_id,action,detail)values(p_id,'email_'||p_state,jsonb_build_object('provider_id',nullif(left(p_provider,100),'')));
end $$;
create function public.ipi_mail_order(p_id uuid)returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('state',state,'attempts',attempts,'recipient',payload->'to'->>0,'provider_id',provider_id,'message',message,'last_attempt_at',last_attempt_at)from ipi_payment_private.mail_jobs where order_id=p_id;
$$;
do $$declare r record;begin
 for r in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'and p.proname in('ipi_mail_admin','ipi_mail_secret','ipi_mail_prepare','ipi_mail_claim','ipi_mail_finish','ipi_mail_order')loop
 execute format('revoke all on function %s from public,anon,authenticated',r.signature);execute format('grant execute on function %s to service_role',r.signature);
 end loop;
end $$;
