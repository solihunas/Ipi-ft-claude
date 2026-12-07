begin;
set local role service_role;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); t uuid:=gen_random_uuid(); challenge uuid:=gen_random_uuid(); result jsonb; n integer;
begin
if has_function_privilege('anon','public.ipi_shop_admin_dashboard(timestamptz,timestamptz,text,text,boolean,integer)','EXECUTE') then raise exception 'anon dashboard access';end if;
if has_function_privilege('authenticated','public.ipi_shop_admin_verify(uuid,text,text)','EXECUTE') then raise exception 'authenticated login RPC access';end if;
if has_table_privilege('anon','ipi_payment_private.orders','SELECT') then raise exception 'anon orders access';end if;
if not public.ipi_shop_admin_challenge(challenge,'test-hash') then raise exception 'challenge creation';end if;
if public.ipi_shop_admin_verify(challenge,'wrong','wrong-session') then raise exception 'wrong code accepted';end if;
if not public.ipi_shop_admin_verify(challenge,'test-hash','test-session') then raise exception 'valid code denied';end if;
if public.ipi_shop_admin_verify(challenge,'test-hash','second-session') then raise exception 'OTP replay';end if;
if not public.ipi_shop_admin_session('test-session') then raise exception 'session unavailable';end if;
perform public.ipi_shop_admin_logout('test-session');
if public.ipi_shop_admin_session('test-session') then raise exception 'logout did not revoke';end if;
for n in 1..3 loop
 perform public.ipi_shop_reserve((array[a,b,t])[n],'payload-'||n,'test-ip-'||n);
 perform public.ipi_shop_record_order(jsonb_build_object('order_id',(array[a,b,t])[n],'product_id','1','product_name','SQL test','customer_name','Test','contact','test@example.com','note','','method','{}'::jsonb,'currency',case when n=2 then 'USDT' else 'IDR' end,'expected_amount',case when n=2 then 4 else 50123 end,'receipt_path','test.png','is_test',n=3));
end loop;
if public.ipi_shop_admin_update(a,1,'deliver')<>'invalid' then raise exception 'delivery before payment';end if;
if public.ipi_shop_admin_update(a,1,'approve',50123)<>'ok' then raise exception 'approval failed';end if;
if public.ipi_shop_admin_update(a,1,'approve',50123)<>'conflict' then raise exception 'stale approval';end if;
if public.ipi_shop_admin_update(a,2,'deliver')<>'ok' then raise exception 'delivery failed';end if;
if public.ipi_shop_admin_update(b,1,'approve',4)<>'ok' then raise exception 'crypto approval';end if;
if public.ipi_shop_admin_update(t,1,'approve',999999)<>'ok' then raise exception 'test approval';end if;
result:=public.ipi_shop_admin_dashboard(now()-interval '1 day',now()+interval '1 day');
if (result->'summary'->>'submitted')::integer<>2 then raise exception 'test order counted';end if;
if (result->'summary'->>'approved')::integer<>2 then raise exception 'test approval counted';end if;
if (result->'summary'->'currencies'->0->>'gross')::numeric<>50123 then raise exception 'IDR total wrong';end if;
if (result->'summary'->'currencies'->1->>'gross')::numeric<>4 then raise exception 'USDT total wrong';end if;
if public.ipi_shop_admin_update(a,3,'refund')<>'ok' then raise exception 'refund failed';end if;
result:=public.ipi_shop_admin_dashboard(now()-interval '1 day',now()+interval '1 day');
if (result->'summary'->'currencies'->0->>'refunds')::numeric<>50123 then raise exception 'refund total wrong';end if;
if (result->'summary'->'currencies'->0->>'gross')::numeric<>50123 then raise exception 'refund changed gross';end if;
if public.ipi_shop_reserve(a,'payload-1','test-ip-1')<>'sent' then raise exception 'saved order duplicate retry';end if;
raise notice 'Database security, OTP replay, payment state transitions, currency separation, test exclusion, refunds and idempotency passed';
end $$;
rollback;
