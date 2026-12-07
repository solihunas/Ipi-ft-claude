begin;
set local role service_role;
select public.ipi_site_record('[{"id":"11111111-1111-4111-8111-111111111111","visitor":"visitor-a","session":"session-a","kind":"page_view","page":"home"},{"id":"22222222-2222-4222-8222-222222222222","visitor":"visitor-a","session":"session-a","kind":"page_view","page":"product-1"},{"id":"33333333-3333-4333-8333-333333333333","visitor":"visitor-a","session":"session-a","kind":"group_view","page":"home","group":"challenge","placement":"floating"},{"id":"44444444-4444-4444-8444-444444444444","visitor":"visitor-a","session":"session-a","kind":"group_click","page":"home","group":"challenge","placement":"floating"}]','ip-a');
do $$declare result jsonb; n integer;begin
 result:=public.ipi_site_summary(now()-interval '1 day',now()+interval '1 day');
 if result->'totals'<> '{"visitors":1,"sessions":1,"views":2,"group_clicks":1}'::jsonb then raise exception 'wrong totals: %',result;end if;
 if result->'groups'->0->>'views'<>'1' or result->'groups'->0->>'clicks'<>'1' then raise exception 'wrong group totals';end if;
 n:=public.ipi_site_record('[{"id":"11111111-1111-4111-8111-111111111111","visitor":"visitor-a","session":"session-a","kind":"page_view","page":"home"}]','ip-a');
 if n<>0 then raise exception 'duplicate event counted';end if;
 if has_function_privilege('anon','public.ipi_site_summary(timestamptz,timestamptz)','execute') or has_table_privilege('authenticated','ipi_payment_private.site_events','select') then raise exception 'private traffic exposed';end if;
end $$;
rollback;
