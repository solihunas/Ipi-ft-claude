alter table ipi_payment_private.mail_settings add column last_test jsonb;
create function public.ipi_mail_save_all(p_settings jsonb,p_templates jsonb,p_key text default '')returns jsonb language plpgsql security invoker set search_path='' as $$
declare s ipi_payment_private.mail_settings;t jsonb;v_version integer;r jsonb;begin
 select * into s from ipi_payment_private.mail_settings where id for update;
 if s.version<>(p_settings->>'version')::integer then return jsonb_build_object('conflict',true);end if;
 if jsonb_typeof(p_templates)<>'array'or jsonb_array_length(p_templates)>7 then raise exception 'invalid_templates';end if;
 for t in select value from jsonb_array_elements(p_templates)order by value->>'product_id'loop
 select version into v_version from ipi_payment_private.mail_templates where product_id=t->>'product_id'for update;
 if not found or v_version<>(t->>'version')::integer then return jsonb_build_object('conflict',true);end if;
 end loop;
 -- All version checks happen before the first write; Vault updates share the transaction.
 perform public.ipi_mail_admin('settings',p_settings);
 for t in select value from jsonb_array_elements(p_templates)loop perform public.ipi_mail_admin('template',t);end loop;
 if p_key<>''then perform public.ipi_mail_admin('key',jsonb_build_object('key',p_key));end if;
 return public.ipi_mail_admin('get','{}');
end $$;
create function public.ipi_mail_test_result(p_state text,p_code text,p_status integer,p_message text)returns void language sql security invoker set search_path='' as $$
 update ipi_payment_private.mail_settings set last_test=jsonb_build_object('state',left(p_state,20),'code',left(p_code,50),'http_status',p_status,'message',left(p_message,500),'checked_at',now())where id;
$$;
revoke all on function public.ipi_mail_save_all(jsonb,jsonb,text),public.ipi_mail_test_result(text,text,integer,text)from public,anon,authenticated;
grant execute on function public.ipi_mail_save_all(jsonb,jsonb,text),public.ipi_mail_test_result(text,text,integer,text)to service_role;
