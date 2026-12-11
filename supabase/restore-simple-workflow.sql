-- Restore the previous simple workflow without deleting customer data or audit history.
drop trigger if exists orders_data_class on ipi_payment_private.orders;
drop trigger if exists orders_test_flag on ipi_payment_private.orders;
delete from ipi_payment_private.test_sessions;
-- Retire the additional test/classification API; retain its private records for history.
do $$declare r record;begin
 for r in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'and p.proname like 'ipi_ops_%'loop
 execute format('revoke all on function %s from public,anon,authenticated,service_role',r.signature);
 end loop;
end $$;
create or replace function public.ipi_shop_record_order(p_order jsonb)returns void language sql security invoker set search_path=''as $$
 insert into ipi_payment_private.orders(order_id,product_id,product_name,customer_name,contact,whatsapp,note,method,currency,expected_amount,receipt_path,is_test)
 values((p_order->>'order_id')::uuid,p_order->>'product_id',p_order->>'product_name',p_order->>'customer_name',p_order->>'contact',coalesce(p_order->>'whatsapp',''),p_order->>'note',p_order->'method',p_order->>'currency',(p_order->>'expected_amount')::numeric,p_order->>'receipt_path',coalesce((p_order->>'is_test')::boolean,false))on conflict(order_id)do nothing;
$$;
create or replace function public.ipi_shop_admin_dashboard(p_from timestamptz,p_until timestamptz,p_status text default '',p_search text default '',p_tests boolean default false,p_page integer default 1)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare summary jsonb; rows_data jsonb; products jsonb; daily jsonb; total_rows bigint;
begin
 if p_until<=p_from or p_from is null or p_until is null then raise exception 'invalid_period';end if;
 with scoped as(select * from ipi_payment_private.orders where p_tests or not is_test)
 select jsonb_build_object(
 'submitted',(select count(*) from scoped where submitted_at>=p_from and submitted_at<p_until),
 'pending',(select count(*) from scoped where payment_status='pending' and submitted_at>=p_from and submitted_at<p_until),
 'undelivered',(select count(*) from scoped where payment_status='paid' and delivered_at is null),
 'approved',(select count(*) from scoped where verified_at>=p_from and verified_at<p_until),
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
 from ipi_payment_private.orders where(p_tests or not is_test) and payment_status='paid' and verified_at>=p_from and verified_at<p_until
 group by product_id,product_name,currency order by amount desc limit 12)t;
 select coalesce(jsonb_agg(t order by t.day,t.currency),'[]'::jsonb) into daily from(
 select(verified_at at time zone 'Asia/Jakarta')::date as day,currency,sum(received_amount) as amount,count(*) as count
 from ipi_payment_private.orders where(p_tests or not is_test) and verified_at>=p_from and verified_at<p_until group by 1,2)t;
 return jsonb_build_object('summary',summary,'orders',rows_data,'products',products,'daily',daily,'total',total_rows,'page',greatest(1,p_page),'page_size',30);
end $$;
create or replace function public.ipi_ai_admin(p_action text,p_data jsonb default '{}')returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_id uuid;v_key uuid;v_count integer;r ipi_payment_private.ai_settings;begin
 if p_action='get' then
 select * into r from ipi_payment_private.ai_settings where id;
 return jsonb_build_object('settings',to_jsonb(r),'key_configured',exists(select 1 from vault.secrets where name='ipi_shop_deepseek_key'),'entries',coalesce((select jsonb_agg(k order by k.archived,k.updated_at desc)from ipi_payment_private.ai_knowledge k),'[]'),'unanswered',coalesce((select jsonb_agg(x)from(select question,created_at,source from ipi_payment_private.ai_requests where source='unanswered' order by created_at desc limit 30)x),'[]'),'usage',jsonb_build_object('today',(select count(*)from ipi_payment_private.ai_requests where ai_called and (created_at at time zone 'Asia/Jakarta')::date=(now()at time zone 'Asia/Jakarta')::date),'month',(select count(*)from ipi_payment_private.ai_requests where ai_called and date_trunc('month',created_at at time zone 'Asia/Jakarta')=date_trunc('month',now()at time zone 'Asia/Jakarta'))));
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
create or replace function public.ipi_mail_claim(p_id uuid)returns jsonb language plpgsql security invoker set search_path='' as $$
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
create or replace function public.ipi_tg_orders()returns jsonb language sql stable security invoker set search_path=''as $$
 select coalesce(jsonb_agg(x),'[]')from(select order_id,product_name,customer_name,contact,whatsapp,expected_amount,currency,payment_status,version,is_test,delivered_at from ipi_payment_private.orders where payment_status='pending'or(payment_status='paid'and delivered_at is null)order by submitted_at desc limit 5)x;
$$;
