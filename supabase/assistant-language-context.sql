-- Keep explicit language choices available after they leave the recent chat context.
create or replace function public.ipi_ai_context(p_session text,p_ip text)returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('settings',(select to_jsonb(s)from ipi_payment_private.ai_settings s where id),'key',(select decrypted_secret from vault.decrypted_secrets where name='ipi_shop_deepseek_key'),'entries',coalesce((select jsonb_agg(k)from(select id,question,keywords,answer,kind from ipi_payment_private.ai_knowledge where published and not archived order by updated_at desc limit 100)k),'[]'),'history',coalesce((select jsonb_agg(x order by x.created_at)from(select question,answer,created_at from ipi_payment_private.ai_requests where session_hash=p_session and ip_hash=p_ip and state='done' and source in('ai','faq','guide','catalog')and created_at>now()-interval '30 minutes' order by created_at desc limit 4)x),'[]'),
 'language_candidates', coalesce((
   select jsonb_agg(candidate.question order by candidate.created_at, candidate.id)
   from (
     select id, question, created_at
     from ipi_payment_private.ai_requests
     where session_hash = p_session and ip_hash = p_ip and state = 'done'
       and source in ('ai','faq','guide','catalog','fallback','unanswered')
       and created_at >= now() - interval '32 days'
       and length(question) <= 100
       and question ~* '(french|fran[çc]ais|pra[n]cis|perancis|english|inggris|indonesia)'
     order by created_at desc, id desc
     limit 100
   ) candidate
 ), '[]'));
$$;
