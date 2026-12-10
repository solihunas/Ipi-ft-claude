begin;
set local role service_role;
do $$declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();r jsonb;begin
 if has_column_privilege('anon','ipi_payment_private.orders','whatsapp','select')then raise exception 'WhatsApp contact exposed';end if;
 perform public.ipi_shop_reserve(a,'buyer-contact-a','buyer-contact-ip-a');
 perform public.ipi_shop_record_order(jsonb_build_object('order_id',a,'product_id','1','product_name','Contact test','customer_name','Test buyer','contact','buyer@example.com','whatsapp','+62 812-3456-7890','note','','method','{}'::jsonb,'currency','IDR','expected_amount',50123,'receipt_path','test.png','is_test',true));
 r:=public.ipi_shop_admin_order(a);if r->'order'->>'contact' is distinct from 'buyer@example.com'or r->'order'->>'whatsapp' is distinct from '+62 812-3456-7890'then raise exception 'contact fields mixed';end if;
 perform public.ipi_shop_reserve(b,'buyer-contact-b','buyer-contact-ip-b');
 perform public.ipi_shop_record_order(jsonb_build_object('order_id',b,'product_id','1','product_name','Legacy test','customer_name','Test buyer','contact','081234567890','note','','method','{}'::jsonb,'currency','IDR','expected_amount',50123,'receipt_path','test.png','is_test',true));
 if(select whatsapp from ipi_payment_private.orders where order_id=b)<>''then raise exception 'optional WA default';end if;
 perform public.ipi_mail_admin('key',jsonb_build_object('key','re_TEST00000000000000000'));update ipi_payment_private.mail_settings set enabled=true where id;update ipi_payment_private.mail_templates set enabled=true,body='Product access'where product_id='1';
 r:=public.ipi_mail_prepare(a,1,true,50123);if r->>'state' is distinct from 'prepared'then raise exception 'email with optional WA failed';end if;
 if(select payload->'to'->>0 from ipi_payment_private.mail_jobs where order_id=a)<>'buyer@example.com'then raise exception 'delivery used WhatsApp';end if;
 r:=public.ipi_mail_prepare(b,1,true,50123);if r->>'error' is distinct from 'email_required'then raise exception 'legacy phone used for auto mail';end if;
end $$;
rollback;
