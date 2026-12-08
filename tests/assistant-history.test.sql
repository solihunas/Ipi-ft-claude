begin;
set local role service_role;
do $$declare result jsonb;begin
 if has_function_privilege('anon','public.ipi_ai_history(text,text,integer)','execute')or has_function_privilege('authenticated','public.ipi_ai_history(text,text,integer)','execute')then raise exception 'chat history exposed';end if;
 insert into ipi_payment_private.ai_requests(id,session_hash,ip_hash,question,answer,source,state,ai_called,created_at)
 select gen_random_uuid(),'history-session','private-network','history-alpha '||n,'answer '||n,case when n=1 then 'unanswered'else 'ai'end,case when n=2 then 'pending'else 'done'end,true,now()-n*interval '1 second'from generate_series(1,25)n;
 insert into ipi_payment_private.ai_requests(id,session_hash,ip_hash,question,answer,source,state,created_at)values(gen_random_uuid(),'history-session','private-network','history-alpha old','old answer','guide','done',now()-interval '33 days');
 result:=public.ipi_ai_history('history-alpha','',1);
 if (result->>'total')::integer<>25 or jsonb_array_length(result->'rows')<>20 then raise exception 'history page 1 incorrect';end if;
 if result::text like '%private-network%'or result::text like '%session_hash%'then raise exception 'raw identifier exposed';end if;
 result:=public.ipi_ai_history('history-alpha','',2);if jsonb_array_length(result->'rows')<>5 then raise exception 'history page 2 incorrect';end if;
 result:=public.ipi_ai_history('history-alpha','unanswered',1);if(result->>'total')::integer<>1 then raise exception 'history source filtering failed';end if;
 result:=public.ipi_ai_history('history-alpha','pending',1);if(result->>'total')::integer<>1 then raise exception 'history pending filtering failed';end if;
 result:=public.ipi_ai_context('history-session','private-network');if jsonb_array_length(result->'history')<>4 then raise exception 'four-turn context missing';end if;
end $$;
rollback;
