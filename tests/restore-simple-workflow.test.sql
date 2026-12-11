begin;
set local role service_role;
select public.ipi_shop_reserve('d807b228-acd8-4ddc-b26e-e2e9450b21df','restore-simple','restore-simple-ip');
select public.ipi_shop_record_order(jsonb_build_object('order_id','d807b228-acd8-4ddc-b26e-e2e9450b21df','product_id','1','product_name','Restore fixture','customer_name','Buyer','contact','buyer@example.com','note','','method','{}'::jsonb,'currency','IDR','expected_amount',50123,'receipt_path','fixture.png','data_class','unreviewed','is_test',false));
reset role;
\ir ../supabase/restore-simple-workflow.sql
set local role service_role;
do $$declare r jsonb;begin
 if not exists(select 1 from ipi_payment_private.orders where order_id='d807b228-acd8-4ddc-b26e-e2e9450b21df'and data_class='unreviewed'and not is_test)then raise exception 'Existing order lost or reclassified';end if;
 if has_function_privilege('service_role','public.ipi_ops_test_start(text,text,text)','execute')or has_function_privilege('anon','public.ipi_shop_admin_dashboard(timestamptz,timestamptz,text,text,boolean,integer)','execute')then raise exception 'Retired capability or dashboard accessible';end if;
 perform public.ipi_mail_admin('key',jsonb_build_object('key','re_TEST00000000000000000'));
 update ipi_payment_private.mail_settings set enabled=true where id;
 update ipi_payment_private.mail_templates set enabled=true,body='Product access'where product_id='1';
 r:=public.ipi_mail_prepare('d807b228-acd8-4ddc-b26e-e2e9450b21df',1,true,50123);
 if r->>'state'is distinct from 'prepared'then raise exception 'Extra classification still blocks mail: %',r;end if;
 if(select payload->'to'->>0 from ipi_payment_private.mail_jobs where order_id='d807b228-acd8-4ddc-b26e-e2e9450b21df')<>'buyer@example.com'then raise exception 'Wrong email recipient';end if;
 r:=public.ipi_shop_admin_dashboard(now()-interval '1 day',now()+interval '1 day');
 if(r->'summary'->>'approved')::integer<>1 then raise exception 'Original paid statistics not restored: %',r;end if;
end $$;
commit;
