-- History is admin-only; no changes to orders, sessions or the stored provider key.
create or replace function public.ipi_ai_context(p_session text,p_ip text)returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('settings',(select to_jsonb(s)from ipi_payment_private.ai_settings s where id),'key',(select decrypted_secret from vault.decrypted_secrets where name='ipi_shop_deepseek_key'),'entries',coalesce((select jsonb_agg(k)from(select id,question,keywords,answer,kind from ipi_payment_private.ai_knowledge where published and not archived order by updated_at desc limit 100)k),'[]'),'history',coalesce((select jsonb_agg(x order by x.created_at)from(select question,answer,created_at from ipi_payment_private.ai_requests where session_hash=p_session and ip_hash=p_ip and state='done' and source in('ai','faq','guide','catalog')and created_at>now()-interval '30 minutes' order by created_at desc limit 4)x),'[]'));
$$;
revoke all on function public.ipi_ai_context(text,text) from public,anon,authenticated;
grant execute on function public.ipi_ai_context(text,text) to service_role;
create or replace function public.ipi_ai_history(p_search text default '',p_source text default '',p_page integer default 1)returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare rows_data jsonb;n bigint;v_page integer:=greatest(1,least(p_page,100000));begin
 select count(*)into n from ipi_payment_private.ai_requests where created_at>=now()-interval '32 days'
 and(p_search=''or strpos(lower(question||' '||answer),lower(left(p_search,100)))>0)
 and(p_source=''or(p_source='pending'and state='pending')or source=p_source);
 select coalesce(jsonb_agg(x order by x.created_at desc,x.id),'[]')into rows_data from(
 select id,question,answer,source,state,ai_called,created_at,left(session_hash,8)as conversation
 from ipi_payment_private.ai_requests where created_at>=now()-interval '32 days'
 and(p_search=''or strpos(lower(question||' '||answer),lower(left(p_search,100)))>0)
 and(p_source=''or(p_source='pending'and state='pending')or source=p_source)
 order by created_at desc,id limit 20 offset(v_page-1)*20)x;
 return jsonb_build_object('rows',rows_data,'total',n,'page',v_page,'page_size',20,'retention_days',32);
end $$;
revoke all on function public.ipi_ai_history(text,text,integer) from public,anon,authenticated;
grant execute on function public.ipi_ai_history(text,text,integer) to service_role;
