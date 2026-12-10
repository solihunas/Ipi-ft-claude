begin;
set local role service_role;
do $$declare r jsonb;v integer;tv integer;begin
 if has_function_privilege('anon','public.ipi_mail_save_all(jsonb,jsonb,text)','execute')or has_function_privilege('authenticated','public.ipi_mail_test_result(text,text,integer,text)','execute')then raise exception 'mail settings exposed';end if;
 select version into v from ipi_payment_private.mail_settings where id;select version into tv from ipi_payment_private.mail_templates where product_id='1';
 r:=public.ipi_mail_save_all(jsonb_build_object('version',v,'enabled',false,'reply_to',''),jsonb_build_array(jsonb_build_object('product_id','1','version',tv+1,'subject','wrong version','body','Not applied','enabled',true)));
 if not(r->>'conflict')::boolean then raise exception 'conflict not reported';end if;
 if(select version from ipi_payment_private.mail_settings where id)<>v then raise exception 'partial settings save on conflict';end if;
 r:=public.ipi_mail_save_all(jsonb_build_object('version',v,'enabled',true,'reply_to','support@example.com'),jsonb_build_array(jsonb_build_object('product_id','1','version',tv,'subject','Your product','body','Access info','enabled',true)),'re_TEST00000000000000000');
 if not(r->'settings'->>'enabled')::boolean or r::text like '%re_TEST%'then raise exception 'atomic save/key exposure';end if;
 if(select body from ipi_payment_private.mail_templates where product_id='1')<>'Access info'then raise exception 'template not saved';end if;
 perform public.ipi_mail_test_result('failed','domain_unverified',403,'Domain not ready');
 r:=public.ipi_mail_admin('get','{}');if r->'settings'->'last_test'->>'code' is distinct from 'domain_unverified'then raise exception 'test diagnosis not retained';end if;
end $$;
rollback;
