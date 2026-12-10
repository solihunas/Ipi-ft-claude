-- Preserve existing records. Only previous explicit test flags are retained as test.
alter table ipi_payment_private.orders add column data_class text not null default 'unreviewed' check(data_class in('real','test','unreviewed')),add column test_recipient text not null default '' check(length(test_recipient)<=100);
update ipi_payment_private.orders set data_class=case when is_test then 'test' else 'unreviewed' end;
alter table ipi_payment_private.ai_requests add column data_class text not null default 'unreviewed' check(data_class in('real','test','unreviewed')),add column data_version integer not null default 1;
create table ipi_payment_private.test_sessions(id uuid primary key default gen_random_uuid(),token_hash text not null unique,admin_hash text not null references ipi_payment_private.admin_sessions(token_hash)on delete cascade,recipient text not null default '',created_at timestamptz not null default now(),expires_at timestamptz not null);
create table ipi_payment_private.data_audit(id bigint generated always as identity primary key,entity text not null,entity_id uuid,before_class text,after_class text,affected integer not null default 1,at timestamptz not null default now());
alter table ipi_payment_private.test_sessions enable row level security;
alter table ipi_payment_private.data_audit enable row level security;
revoke all on ipi_payment_private.test_sessions,ipi_payment_private.data_audit from public,anon,authenticated;
grant select,insert,update,delete on ipi_payment_private.test_sessions,ipi_payment_private.data_audit to service_role;
grant usage,select on sequence ipi_payment_private.data_audit_id_seq to service_role;
insert into ipi_payment_private.data_audit(entity,entity_id,before_class,after_class)select 'order_baseline',order_id,case when is_test then 'test'else 'unspecified'end,data_class from ipi_payment_private.orders;
insert into ipi_payment_private.data_audit(entity,before_class,after_class,affected)select 'chat_baseline','unspecified','unreviewed',count(*)from ipi_payment_private.ai_requests;
-- Compatibility with existing boolean classification controls.
create function ipi_payment_private.sync_data_class()returns trigger language plpgsql security invoker set search_path=''as $$begin
 if TG_OP='INSERT' and NEW.is_test then NEW.data_class:='test';end if;
 NEW.is_test:=NEW.data_class='test';return NEW;
end $$;
create function ipi_payment_private.sync_test_flag()returns trigger language plpgsql security invoker set search_path=''as $$begin
 NEW.data_class:=case when NEW.is_test then 'test'else 'real'end;return NEW;
end $$;
create trigger orders_data_class before insert or update of data_class on ipi_payment_private.orders for each row execute function ipi_payment_private.sync_data_class();
create trigger orders_test_flag before update of is_test on ipi_payment_private.orders for each row execute function ipi_payment_private.sync_test_flag();
create function public.ipi_ops_test_start(p_admin text,p_hash text,p_recipient text default '')returns jsonb language plpgsql security invoker set search_path=''as $$
declare v_exp timestamptz;v_id uuid;begin
 select least(expires_at,now()+interval '2 hours')into v_exp from ipi_payment_private.admin_sessions where token_hash=p_admin and expires_at>now();
 if not found or p_hash!~'^[a-f0-9]{64}$'then raise exception 'invalid_session';end if;
 if p_recipient<>'' and(p_recipient!~'^[^[:space:]@<>;,]+@[^[:space:]@<>;,]+\.[^[:space:]@<>;,]+$'or length(p_recipient)>100)then raise exception 'invalid_recipient';end if;
 delete from ipi_payment_private.test_sessions where expires_at<now();
 insert into ipi_payment_private.test_sessions(token_hash,admin_hash,recipient,expires_at)values(p_hash,p_admin,p_recipient,v_exp)returning id into v_id;
 return jsonb_build_object('id',v_id,'expires_at',v_exp,'recipient',p_recipient);
end $$;
create function public.ipi_ops_test_context(p_hash text)returns jsonb language sql stable security invoker set search_path=''as $$
 select jsonb_build_object('id',t.id,'recipient',t.recipient,'expires_at',t.expires_at)from ipi_payment_private.test_sessions t join ipi_payment_private.admin_sessions s on s.token_hash=t.admin_hash where t.token_hash=p_hash and t.expires_at>now()and s.expires_at>now();
$$;
create function public.ipi_ops_test_stop(p_admin text)returns void language sql security invoker set search_path=''as $$delete from ipi_payment_private.test_sessions where admin_hash=p_admin$$;
create function public.ipi_ops_get(p_class text default '')returns jsonb language sql stable security invoker set search_path=''as $$
 select jsonb_build_object('orders',(select jsonb_build_object('real',count(*)filter(where data_class='real'),'test',count(*)filter(where data_class='test'),'unreviewed',count(*)filter(where data_class='unreviewed'))from ipi_payment_private.orders),'chats',(select jsonb_build_object('real',count(*)filter(where data_class='real'),'test',count(*)filter(where data_class='test'),'unreviewed',count(*)filter(where data_class='unreviewed'))from ipi_payment_private.ai_requests where created_at>=now()-interval '32 days'),'rows',coalesce((select jsonb_agg(x order by x.submitted_at desc)from(select order_id,product_name,customer_name,payment_status,data_class,version,submitted_at from ipi_payment_private.orders where p_class=''or data_class=p_class order by submitted_at desc limit 100)x),'[]'),'audit',coalesce((select jsonb_agg(a order by a.id desc)from(select id,entity,entity_id,before_class,after_class,affected,at from ipi_payment_private.data_audit order by id desc limit 20)a),'[]'));
$$;
create function public.ipi_ops_classify(p_entity text,p_id uuid,p_version integer,p_class text,p_recipient text default '')returns jsonb language plpgsql security invoker set search_path=''as $$
declare old_class text;v_version integer;v_session text;n integer;begin
 if p_class not in('real','test','unreviewed')then raise exception 'invalid_class';end if;
 if p_recipient<>''and(p_recipient!~'^[^[:space:]@<>;,]+@[^[:space:]@<>;,]+\.[^[:space:]@<>;,]+$'or length(p_recipient)>100)then raise exception 'invalid_recipient';end if;
 if p_entity='order'then
 select data_class,version into old_class,v_version from ipi_payment_private.orders where order_id=p_id for update;
 if not found then return '{"error":"missing"}';end if;
 if v_version<>p_version then return '{"error":"conflict"}';end if;
 if exists(select 1 from ipi_payment_private.mail_jobs where order_id=p_id and state='sending'and last_attempt_at>now()-interval '2 minutes')then return '{"error":"busy"}';end if;
 update ipi_payment_private.orders set data_class=p_class,test_recipient=case when p_class='test'then coalesce(nullif(p_recipient,''),test_recipient)else ''end,version=version+1 where order_id=p_id;
 insert into ipi_payment_private.order_audit(order_id,action,detail)values(p_id,'data_class',jsonb_build_object('before',old_class,'after',p_class));n:=1;
 elsif p_entity='chat'then
 select session_hash into v_session from ipi_payment_private.ai_requests where id=p_id;
 if not found then return '{"error":"missing"}';end if;
 perform pg_advisory_xact_lock(hashtext(v_session));
 select data_class,data_version into old_class,v_version from ipi_payment_private.ai_requests where id=p_id for update;
 if v_version<>p_version then return '{"error":"conflict"}';end if;
 update ipi_payment_private.ai_requests set data_class=p_class,data_version=data_version+1 where session_hash=v_session;get diagnostics n=row_count;
 else raise exception 'invalid_entity';end if;
 insert into ipi_payment_private.data_audit(entity,entity_id,before_class,after_class,affected)values(p_entity,p_id,old_class,p_class,n);
 return jsonb_build_object('saved',true,'affected',n);
end $$;
create function public.ipi_ops_ai_reserve(p_id uuid,p_session text,p_ip text,p_question text,p_class text)returns jsonb language plpgsql security invoker set search_path=''as $$
declare r jsonb;begin
 if p_class not in('real','test')then raise exception 'invalid_class';end if;
 r:=public.ipi_ai_reserve(p_id,p_session,p_ip,p_question);
 if r->>'state'='reserved'then update ipi_payment_private.ai_requests set data_class=p_class where id=p_id;end if;return r;
end $$;

create or replace function public.ipi_shop_record_order(p_order jsonb)returns void language sql security invoker set search_path=''as $$
 insert into ipi_payment_private.orders(order_id,product_id,product_name,customer_name,contact,whatsapp,data_class,test_recipient,note,method,currency,expected_amount,receipt_path,is_test)
 values((p_order->>'order_id')::uuid,p_order->>'product_id',p_order->>'product_name',p_order->>'customer_name',p_order->>'contact',coalesce(p_order->>'whatsapp',''),coalesce(p_order->>'data_class',case when(p_order->>'is_test')::boolean then 'test'else 'unreviewed'end),coalesce(p_order->>'test_recipient',''),p_order->>'note',p_order->'method',p_order->>'currency',(p_order->>'expected_amount')::numeric,p_order->>'receipt_path',coalesce((p_order->>'is_test')::boolean,false))on conflict(order_id)do nothing;
$$;

create or replace function public.ipi_shop_admin_dashboard(p_from timestamptz,p_until timestamptz,p_status text default '',p_search text default '',p_tests boolean default false,p_page integer default 1)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare summary jsonb; rows_data jsonb; products jsonb; daily jsonb; total_rows bigint;
begin
 if p_until<=p_from or p_from is null or p_until is null then raise exception 'invalid_period';end if;
 with scoped as(select * from ipi_payment_private.orders where p_tests or data_class='real')
 select jsonb_build_object(
 'submitted',(select count(*) from scoped where submitted_at>=p_from and submitted_at<p_until),
 'pending',(select count(*) from scoped where payment_status='pending' and submitted_at>=p_from and submitted_at<p_until),
 'undelivered',(select count(*) from scoped where payment_status='paid' and delivered_at is null),
 'approved',(select count(*) from scoped where verified_at>=p_from and verified_at<p_until),
 'review_orders',(select count(*)from ipi_payment_private.orders where data_class='unreviewed'and submitted_at>=p_from and submitted_at<p_until),
 'test_orders',(select count(*) from ipi_payment_private.orders where is_test and submitted_at>=p_from and submitted_at<p_until),
 'currencies',(select jsonb_agg(t) from(
 select c as currency,
 coalesce((select sum(received_amount) from scoped where currency=c and verified_at>=p_from and verified_at<p_until),0) as gross,
 coalesce((select sum(received_amount) from scoped where currency=c and refunded_at>=p_from and refunded_at<p_until),0) as refunds
 from unnest(array['IDR','USDT']) c)t)) into summary;
 select count(*) into total_rows from ipi_payment_private.orders
 where (p_tests or not is_test) and submitted_at>=p_from and submitted_at<p_until
 and(p_status='' or(p_status='undelivered' and payment_status='paid' and delivered_at is null) or payment_status=p_status)
 and(p_search='' or strpos(lower(customer_name||' '||contact||' '||product_name||' '||order_id::text),lower(left(p_search,100)))>0);
 select coalesce(jsonb_agg(t),'[]'::jsonb) into rows_data from(
 select * from ipi_payment_private.orders
 where(p_tests or not is_test) and submitted_at>=p_from and submitted_at<p_until
 and(p_status='' or(p_status='undelivered' and payment_status='paid' and delivered_at is null) or payment_status=p_status)
 and(p_search='' or strpos(lower(customer_name||' '||contact||' '||product_name||' '||order_id::text),lower(left(p_search,100)))>0)
 order by submitted_at desc,order_id limit 30 offset(greatest(1,least(p_page,100000))-1)*30)t;
 select coalesce(jsonb_agg(t),'[]'::jsonb) into products from(
 select product_id,product_name,currency,count(*) as count,sum(received_amount) as amount
 from ipi_payment_private.orders where(p_tests or data_class='real') and payment_status='paid' and verified_at>=p_from and verified_at<p_until
 group by product_id,product_name,currency order by amount desc limit 12)t;
 select coalesce(jsonb_agg(t order by t.day,t.currency),'[]'::jsonb) into daily from(
 select(verified_at at time zone 'Asia/Jakarta')::date as day,currency,sum(received_amount) as amount,count(*) as count
 from ipi_payment_private.orders where(p_tests or data_class='real') and verified_at>=p_from and verified_at<p_until group by 1,2)t;
 return jsonb_build_object('summary',summary,'orders',rows_data,'products',products,'daily',daily,'total',total_rows,'page',greatest(1,p_page),'page_size',30);
end $$;

create or replace function public.ipi_ops_ai_history(p_search text default '',p_source text default '',p_page integer default 1,p_class text default '')returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare rows_data jsonb;n bigint;v_page integer:=greatest(1,least(p_page,100000));begin
 select count(*)into n from ipi_payment_private.ai_requests where created_at>=now()-interval '32 days' and(case when p_class=''then data_class<>'test'else data_class=p_class end)
 and(p_search=''or strpos(lower(question||' '||answer),lower(left(p_search,100)))>0)
 and(p_source=''or(p_source='pending'and state='pending')or source=p_source);
 select coalesce(jsonb_agg(x order by x.created_at desc,x.id),'[]')into rows_data from(
 select id,question,answer,source,state,ai_called,created_at,data_class,data_version,left(session_hash,8)as conversation
 from ipi_payment_private.ai_requests where created_at>=now()-interval '32 days' and(case when p_class=''then data_class<>'test'else data_class=p_class end)
 and(p_search=''or strpos(lower(question||' '||answer),lower(left(p_search,100)))>0)
 and(p_source=''or(p_source='pending'and state='pending')or source=p_source)
 order by created_at desc,id limit 20 offset(v_page-1)*20)x;
 return jsonb_build_object('rows',rows_data,'total',n,'page',v_page,'page_size',20,'retention_days',32);
end $$;

create or replace function public.ipi_ai_admin(p_action text,p_data jsonb default '{}')returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_id uuid;v_key uuid;v_count integer;r ipi_payment_private.ai_settings;begin
 if p_action='get' then
 select * into r from ipi_payment_private.ai_settings where id;
 return jsonb_build_object('settings',to_jsonb(r),'key_configured',exists(select 1 from vault.secrets where name='ipi_shop_deepseek_key'),'entries',coalesce((select jsonb_agg(k order by k.archived,k.updated_at desc)from ipi_payment_private.ai_knowledge k),'[]'),'unanswered',coalesce((select jsonb_agg(x)from(select question,created_at,source from ipi_payment_private.ai_requests where source='unanswered'and data_class<>'test' order by created_at desc limit 30)x),'[]'),'usage',jsonb_build_object('today',(select count(*)from ipi_payment_private.ai_requests where ai_called and (created_at at time zone 'Asia/Jakarta')::date=(now()at time zone 'Asia/Jakarta')::date),'month',(select count(*)from ipi_payment_private.ai_requests where ai_called and date_trunc('month',created_at at time zone 'Asia/Jakarta')=date_trunc('month',now()at time zone 'Asia/Jakarta'))));
 elsif p_action='settings' then
 update ipi_payment_private.ai_settings set enabled=(p_data->>'enabled')::boolean,doctrine=p_data->>'doctrine',daily_limit=(p_data->>'daily_limit')::integer,monthly_limit=(p_data->>'monthly_limit')::integer,version=version+1 where id and version=(p_data->>'version')::integer;
 if not found then return jsonb_build_object('conflict',true);end if;
 elsif p_action='save' then
 v_id:=nullif(p_data->>'id','')::uuid;
 if v_id is null then
 perform pg_advisory_xact_lock(741905043);
 select count(*)into v_count from ipi_payment_private.ai_knowledge;if v_count>=100 then raise exception 'knowledge_limit';end if;
 insert into ipi_payment_private.ai_knowledge(question,keywords,answer,kind,published)values(p_data->>'question',p_data->>'keywords',p_data->>'answer',p_data->>'kind',(p_data->>'published')::boolean);
 else
 update ipi_payment_private.ai_knowledge set question=p_data->>'question',keywords=p_data->>'keywords',answer=p_data->>'answer',kind=p_data->>'kind',published=(p_data->>'published')::boolean,version=version+1,updated_at=now()where id=v_id and version=(p_data->>'version')::integer;
 if not found then return jsonb_build_object('conflict',true);end if;
 end if;
 elsif p_action='archive' then
 update ipi_payment_private.ai_knowledge set archived=(p_data->>'archived')::boolean,version=version+1,updated_at=now()where id=(p_data->>'id')::uuid and version=(p_data->>'version')::integer;
 if not found then return jsonb_build_object('conflict',true);end if;
 elsif p_action='key' then
 if (p_data->>'key')!~'^sk-[A-Za-z0-9_-]{16,200}$' then raise exception 'invalid_key';end if;
 perform pg_advisory_xact_lock(741905040);
 select id into v_key from vault.secrets where name='ipi_shop_deepseek_key';
 if v_key is null then perform vault.create_secret(p_data->>'key','ipi_shop_deepseek_key','IPI public product assistant only');
 else perform vault.update_secret(v_key,p_data->>'key','ipi_shop_deepseek_key','IPI public product assistant only');end if;
 else raise exception 'invalid_action';end if;
 return jsonb_build_object('saved',true);
end $$;

create or replace function public.ipi_mail_prepare(p_id uuid,p_version integer,p_approve boolean default false,p_amount numeric default null)returns jsonb language plpgsql security invoker set search_path='' as $$
declare o ipi_payment_private.orders;t ipi_payment_private.mail_templates;s ipi_payment_private.mail_settings;j ipi_payment_private.mail_jobs;v_result text;v_subject text;v_body text;v_payload jsonb;v_recipient text;begin
 select * into o from ipi_payment_private.orders where order_id=p_id for update;
 if not found then return jsonb_build_object('error','missing');end if;
 select * into j from ipi_payment_private.mail_jobs where order_id=p_id;
 if j.state='accepted' then return jsonb_build_object('state','accepted','provider_id',j.provider_id);end if;
 if o.data_class='unreviewed'then return jsonb_build_object('error','classification_required');end if;
 v_recipient:=case when o.data_class='test'then o.test_recipient else o.contact end;
 if o.data_class='test'and v_recipient=''then return jsonb_build_object('error','test_recipient_required');end if;
 if j.order_id is not null and(j.payload->'to'->>0 is distinct from v_recipient or(coalesce(j.payload->>'subject','')like '[UJI] %')<>(o.data_class='test'))then return jsonb_build_object('error','delivery_class_changed');end if;
 if o.version<>p_version then return jsonb_build_object('error','conflict');end if;
 if (p_approve and o.payment_status<>'pending')or(not p_approve and o.payment_status<>'paid')then return jsonb_build_object('error','invalid');end if;
 if not p_approve and j.order_id is null and o.delivered_at is not null then return jsonb_build_object('error','delivered_manually');end if;
 if v_recipient!~'^[^[:space:]@<>;,]+@[^[:space:]@<>;,]+\.[^[:space:]@<>;,]+$'then return jsonb_build_object('error','email_required');end if;
 select * into s from ipi_payment_private.mail_settings where id;
 if not s.enabled or not exists(select 1 from vault.secrets where name='ipi_shop_resend_key')then return jsonb_build_object('error','not_configured');end if;
 if j.order_id is null then
 select * into t from ipi_payment_private.mail_templates where product_id=o.product_id;
 if not found or not t.enabled or length(trim(t.body))<3 then return jsonb_build_object('error','template_required');end if;
 v_subject:=replace(replace(replace(t.subject,'{customer_name}',o.customer_name),'{product_name}',o.product_name),'{order_id}',o.order_id::text);
 v_subject:=replace(replace(v_subject,chr(10),' '),chr(13),' ');
 v_body:=replace(replace(replace(t.body,'{customer_name}',o.customer_name),'{product_name}',o.product_name),'{order_id}',o.order_id::text);
 if o.data_class='test'then v_subject:='[UJI] '||v_subject;v_body:='[UJI INTERNAL — BUKAN PESANAN NYATA]'||chr(10)||v_body;end if;
 v_payload:=jsonb_build_object('from','IPI Digital <orders@ipi-digital.com>','to',jsonb_build_array(v_recipient),'subject',v_subject,'text',v_body);
 if s.reply_to<>''then v_payload:=v_payload||jsonb_build_object('reply_to',s.reply_to);end if;
 insert into ipi_payment_private.mail_jobs(order_id,payload)values(p_id,v_payload);
 end if;
 if p_approve then
 v_result:=public.ipi_shop_admin_update(p_id,p_version,'approve',p_amount,null);
 if v_result<>'ok'then raise exception 'approval_failed';end if;
 end if;
 return jsonb_build_object('state','prepared');
end $$;

create or replace function public.ipi_mail_claim(p_id uuid)returns jsonb language plpgsql security invoker set search_path='' as $$
declare o ipi_payment_private.orders;j ipi_payment_private.mail_jobs;v_lease uuid;begin
 select * into o from ipi_payment_private.orders where order_id=p_id for update;
 if not found or o.payment_status<>'paid'then return jsonb_build_object('error','invalid');end if;
 if not exists(select 1 from ipi_payment_private.mail_settings where id and enabled)then return jsonb_build_object('error','not_configured');end if;
 select * into j from ipi_payment_private.mail_jobs where order_id=p_id for update;
 if not found then return jsonb_build_object('error','missing');end if;
 if j.state='accepted'then return jsonb_build_object('state','accepted','provider_id',j.provider_id);end if;
 if o.data_class='unreviewed'then return jsonb_build_object('error','classification_required');end if;
 if (case when o.data_class='test'then o.test_recipient else o.contact end)=''or j.payload->'to'->>0 is distinct from(case when o.data_class='test'then o.test_recipient else o.contact end)or(coalesce(j.payload->>'subject','')like '[UJI] %')<>(o.data_class='test')then return jsonb_build_object('error','delivery_class_changed');end if;
 if j.state='sending'and j.last_attempt_at>now()-interval '2 minutes'then return jsonb_build_object('state','busy');end if;
 if j.state in('sending','unknown')and j.first_attempt_at<now()-interval '23 hours'then return jsonb_build_object('error','review_required');end if;
 if j.last_attempt_at>now()-interval '20 seconds'then return jsonb_build_object('state','busy');end if;
 v_lease:=gen_random_uuid();
 update ipi_payment_private.mail_jobs set state='sending',lease=v_lease,attempts=attempts+1,first_attempt_at=case when state='failed'then now()else coalesce(first_attempt_at,now())end,last_attempt_at=now(),message=''where order_id=p_id;
 return jsonb_build_object('state','claimed','id',j.id,'lease',v_lease,'payload',j.payload);
end $$;

create or replace function public.ipi_tg_orders()returns jsonb language sql stable security invoker set search_path=''as $$
 select coalesce(jsonb_agg(x),'[]')from(select order_id,product_name,customer_name,contact,whatsapp,data_class,expected_amount,currency,payment_status,version,is_test,delivered_at from ipi_payment_private.orders where payment_status='pending'or(payment_status='paid'and delivered_at is null)order by submitted_at desc limit 5)x;
$$;

do $$declare r record;begin
 for r in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'and p.proname in('ipi_ops_test_start','ipi_ops_test_context','ipi_ops_test_stop','ipi_ops_get','ipi_ops_classify','ipi_ops_ai_reserve','ipi_ops_ai_history','ipi_shop_record_order','ipi_shop_admin_dashboard','ipi_ai_admin','ipi_mail_prepare','ipi_mail_claim','ipi_tg_orders')loop
 execute format('revoke all on function %s from public,anon,authenticated',r.signature);execute format('grant execute on function %s to service_role',r.signature);
 end loop;
end $$;
