
create table ipi_payment_private.orders(
 order_id uuid primary key references ipi_payment_private.requests(order_id),
 product_id text not null,product_name text not null,customer_name text not null,contact text not null,note text not null default '',
 method jsonb not null,currency text not null check(currency in('IDR','USDT')),expected_amount numeric(18,2) not null check(expected_amount>0),
 received_amount numeric(18,2),receipt_path text not null,
 payment_status text not null default 'pending' check(payment_status in('pending','paid','rejected','refunded')),
 notification_status text not null default 'pending' check(notification_status in('pending','sent','failed','unknown')),
 is_test boolean not null default false,submitted_at timestamptz not null default now(),verified_at timestamptz,delivered_at timestamptz,refunded_at timestamptz,
 version integer not null default 1,check(received_amount is null or received_amount>0));
create index on ipi_payment_private.orders(submitted_at desc);
create index on ipi_payment_private.orders(verified_at);
create table ipi_payment_private.admin_challenges(id uuid primary key,code_hash text not null,created_at timestamptz not null default now(),expires_at timestamptz not null default now()+interval '5 minutes',attempts integer not null default 0,consumed boolean not null default false);
create table ipi_payment_private.admin_sessions(token_hash text primary key,created_at timestamptz not null default now(),expires_at timestamptz not null default now()+interval '12 hours');
create table ipi_payment_private.order_audit(id bigint generated always as identity primary key,order_id uuid not null references ipi_payment_private.orders(order_id),action text not null,detail jsonb not null default '{}',at timestamptz not null default now());
alter table ipi_payment_private.orders enable row level security;
alter table ipi_payment_private.admin_challenges enable row level security;
alter table ipi_payment_private.admin_sessions enable row level security;
alter table ipi_payment_private.order_audit enable row level security;
revoke all on all tables in schema ipi_payment_private from public,anon,authenticated;
grant select,insert,update,delete on ipi_payment_private.orders,ipi_payment_private.admin_challenges,ipi_payment_private.admin_sessions,ipi_payment_private.order_audit to service_role;
grant usage,select on all sequences in schema ipi_payment_private to service_role;

create function public.ipi_shop_record_order(p_order jsonb) returns void language sql security invoker set search_path='' as $$
 insert into ipi_payment_private.orders(order_id,product_id,product_name,customer_name,contact,note,method,currency,expected_amount,receipt_path,is_test)
 values((p_order->>'order_id')::uuid,p_order->>'product_id',p_order->>'product_name',p_order->>'customer_name',p_order->>'contact',p_order->>'note',p_order->'method',p_order->>'currency',(p_order->>'expected_amount')::numeric,p_order->>'receipt_path',coalesce((p_order->>'is_test')::boolean,false))
 on conflict(order_id) do nothing;
$$;
create function public.ipi_shop_notification(p_order_id uuid,p_state text) returns void language sql security invoker set search_path='' as $$
 update ipi_payment_private.orders set notification_status=p_state where order_id=p_order_id;
$$;
create or replace function public.ipi_shop_reserve(p_order_id uuid,p_payload_hash text,p_ip_hash text) returns text language plpgsql security invoker set search_path='' as $$
declare r ipi_payment_private.requests; n integer; begin
 perform pg_advisory_xact_lock(741905033);
 select * into r from ipi_payment_private.requests where order_id=p_order_id;
 if found then
 if r.payload_hash<>p_payload_hash then return 'conflict';end if;
 if exists(select 1 from ipi_payment_private.orders where order_id=p_order_id) then return 'sent';end if;
 if r.state<>'failed' then return r.state;end if;
 if r.updated_at>now()-interval '1 minute' then return 'limited';end if;
 end if;
 select count(*) into n from ipi_payment_private.requests where ip_hash=p_ip_hash and updated_at>now()-interval '15 minutes';if n>=5 then return 'limited';end if;
 select count(*) into n from ipi_payment_private.requests where updated_at>now()-interval '1 hour';if n>=60 then return 'limited';end if;
 insert into ipi_payment_private.requests(order_id,payload_hash,ip_hash,state) values(p_order_id,p_payload_hash,p_ip_hash,'processing') on conflict(order_id) do update set state='processing',updated_at=now();return 'reserved';
end $$;
create function public.ipi_shop_admin_challenge(p_id uuid,p_hash text) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(741905034);
 if exists(select 1 from ipi_payment_private.admin_challenges where created_at>now()-interval '45 seconds') or (select count(*) from ipi_payment_private.admin_challenges where created_at>now()-interval '1 hour')>=5 then return false;end if;
 delete from ipi_payment_private.admin_challenges where created_at<now()-interval '1 day';
 insert into ipi_payment_private.admin_challenges(id,code_hash) values(p_id,p_hash);return true;
end $$;
create function public.ipi_shop_admin_verify(p_id uuid,p_hash text,p_session_hash text) returns boolean language plpgsql security invoker set search_path='' as $$
declare r ipi_payment_private.admin_challenges;begin
 select * into r from ipi_payment_private.admin_challenges where id=p_id for update;
 if not found or r.consumed or r.expires_at<=now() or r.attempts>=5 then return false;end if;
 update ipi_payment_private.admin_challenges set attempts=attempts+1 where id=p_id;
 if r.code_hash<>p_hash then return false;end if;
 update ipi_payment_private.admin_challenges set consumed=true where id=p_id;
 delete from ipi_payment_private.admin_sessions where expires_at<=now();
 insert into ipi_payment_private.admin_sessions(token_hash) values(p_session_hash);return true;
end $$;
create function public.ipi_shop_admin_session(p_hash text) returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from ipi_payment_private.admin_sessions where token_hash=p_hash and expires_at>now());
$$;
create function public.ipi_shop_admin_logout(p_hash text) returns void language sql security invoker set search_path='' as $$
 delete from ipi_payment_private.admin_sessions where token_hash=p_hash;
$$;
create function public.ipi_shop_admin_dashboard(p_from timestamptz,p_until timestamptz,p_status text default '',p_search text default '',p_tests boolean default false,p_page integer default 1)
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
create function public.ipi_shop_admin_order(p_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('order',to_jsonb(o),'audit',coalesce((select jsonb_agg(a order by a.at desc) from ipi_payment_private.order_audit a where a.order_id=o.order_id),'[]'::jsonb)) from ipi_payment_private.orders o where order_id=p_id;
$$;
create function public.ipi_shop_admin_update(p_id uuid,p_version integer,p_action text,p_amount numeric default null,p_test boolean default null) returns text language plpgsql security invoker set search_path='' as $$
declare r ipi_payment_private.orders;begin
 select * into r from ipi_payment_private.orders where order_id=p_id for update;
 if not found then return 'missing';end if;
 if r.version<>p_version then return 'conflict';end if;
 if p_action='approve' and r.payment_status='pending' and p_amount>0 and p_amount<1000000000000 then
 update ipi_payment_private.orders set payment_status='paid',received_amount=p_amount,verified_at=now() where order_id=p_id;
 elsif p_action='reject' and r.payment_status='pending' then update ipi_payment_private.orders set payment_status='rejected' where order_id=p_id;
 elsif p_action='reopen' and r.payment_status='rejected' then update ipi_payment_private.orders set payment_status='pending' where order_id=p_id;
 elsif p_action='deliver' and r.payment_status='paid' and r.delivered_at is null then update ipi_payment_private.orders set delivered_at=now() where order_id=p_id;
 elsif p_action='undo_delivery' and r.payment_status='paid' and r.delivered_at is not null then update ipi_payment_private.orders set delivered_at=null where order_id=p_id;
 elsif p_action='refund' and r.payment_status='paid' then update ipi_payment_private.orders set payment_status='refunded',refunded_at=now() where order_id=p_id;
 elsif p_action='classify' and p_test is not null then update ipi_payment_private.orders set is_test=p_test where order_id=p_id;
 else return 'invalid';end if;
 update ipi_payment_private.orders set version=version+1 where order_id=p_id;
 insert into ipi_payment_private.order_audit(order_id,action,detail) values(p_id,p_action,jsonb_build_object('previous_status',r.payment_status,'received_amount',case when p_action='approve' then p_amount else r.received_amount end,'test',coalesce(p_test,r.is_test)));return 'ok';
end $$;
do $$ declare r record;begin
 for r in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in('ipi_shop_reserve','ipi_shop_record_order','ipi_shop_notification','ipi_shop_admin_challenge','ipi_shop_admin_verify','ipi_shop_admin_session','ipi_shop_admin_logout','ipi_shop_admin_dashboard','ipi_shop_admin_order','ipi_shop_admin_update') loop
 execute format('revoke all on function %s from public,anon,authenticated',r.signature);
 execute format('grant execute on function %s to service_role',r.signature);
 end loop;
end $$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)values('ipi-shop-receipts','ipi-shop-receipts',false,5242880,array['image/jpeg','image/png','image/webp'])on conflict(id)do nothing;
