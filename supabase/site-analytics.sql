-- Pseudonymous first-party analytics. No raw IPs, names, contacts, or full URLs.
create table ipi_payment_private.site_events(
 event_id uuid primary key,visitor_hash text not null,session_hash text not null,ip_hash text not null,
 kind text not null check(kind in('page_view','group_view','group_click')),
 page text not null check(page ~ '^(home|success|product-[1-6]|checkout-([1-6]|4a|4b))$'),
 group_id text check(group_id in('challenge','signaler')),
 placement text not null default '' check(placement in('','floating','navigation','hero','community','footer','other')),
 source text not null default 'direct' check(length(source)<=100),
 recorded_at timestamptz not null default clock_timestamp(),
 check((kind='page_view' and group_id is null) or(kind<>'page_view' and group_id is not null))
);
alter table ipi_payment_private.site_events enable row level security;
revoke all on ipi_payment_private.site_events from public,anon,authenticated;
grant select,insert,delete on ipi_payment_private.site_events to service_role;
create index on ipi_payment_private.site_events(recorded_at);
create index on ipi_payment_private.site_events(ip_hash,recorded_at);
create index on ipi_payment_private.site_events(group_id,recorded_at) where group_id is not null;
create function public.ipi_site_record(p_events jsonb,p_ip_hash text) returns integer
language plpgsql security invoker set search_path='' as $$
declare inserted integer;begin
 if jsonb_typeof(p_events)<>'array' or jsonb_array_length(p_events)>10 then return 0;end if;
 perform pg_advisory_xact_lock(hashtextextended(p_ip_hash,0));
 if(select count(*) from ipi_payment_private.site_events where ip_hash=p_ip_hash and recorded_at>now()-interval '10 minutes')>=120 then return 0;end if;
 insert into ipi_payment_private.site_events(event_id,visitor_hash,session_hash,ip_hash,kind,page,group_id,placement,source)
 select(e->>'id')::uuid,e->>'visitor',e->>'session',p_ip_hash,e->>'kind',e->>'page',nullif(e->>'group',''),coalesce(e->>'placement',''),coalesce(e->>'source','direct')
 from jsonb_array_elements(p_events)e on conflict(event_id)do nothing;
 get diagnostics inserted=row_count;
 -- 90-day rolling detail retention. Admin explicitly labels this limit.
 delete from ipi_payment_private.site_events where recorded_at<now()-interval '90 days';
 return inserted;
end $$;
create function public.ipi_site_summary(p_from timestamptz,p_until timestamptz) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare totals jsonb;pages jsonb;groups_data jsonb;sources jsonb;placements jsonb;days jsonb;v_from timestamptz;
begin
 if p_from is null or p_until is null or p_until<=p_from then raise exception 'invalid_period';end if;
 v_from:=greatest(p_from,now()-interval '90 days');
 select jsonb_build_object('visitors',count(distinct visitor_hash)filter(where kind='page_view'),'sessions',count(distinct session_hash)filter(where kind='page_view'),'views',count(*)filter(where kind='page_view'),'group_clicks',count(*)filter(where kind='group_click')) into totals
 from ipi_payment_private.site_events where recorded_at>=v_from and recorded_at<p_until;
 select coalesce(jsonb_agg(t order by t.views desc),'[]')into pages from(
 select page,count(*)as views,count(distinct visitor_hash)as visitors from ipi_payment_private.site_events where kind='page_view' and recorded_at>=v_from and recorded_at<p_until group by page)t;
 select coalesce(jsonb_agg(t order by t.group_id),'[]')into groups_data from(
 select group_id,count(*)filter(where kind='group_view')as views,count(*)filter(where kind='group_click')as clicks,count(distinct visitor_hash)filter(where kind='group_click')as unique_clickers
 from ipi_payment_private.site_events where group_id is not null and recorded_at>=v_from and recorded_at<p_until group by group_id)t;
 select coalesce(jsonb_agg(t order by t.views desc),'[]')into sources from(
 select source,count(*)as views,count(distinct visitor_hash)as visitors from ipi_payment_private.site_events where kind='page_view' and recorded_at>=v_from and recorded_at<p_until group by source order by count(*)desc limit 10)t;
 select coalesce(jsonb_agg(t order by t.clicks desc),'[]')into placements from(
 select group_id,placement,count(*)as clicks from ipi_payment_private.site_events where kind='group_click' and recorded_at>=v_from and recorded_at<p_until group by group_id,placement)t;
 select coalesce(jsonb_agg(t order by t.day),'[]')into days from(
 select(recorded_at at time zone 'Asia/Jakarta')::date as day,count(*)as views,count(distinct visitor_hash)as visitors from ipi_payment_private.site_events where kind='page_view' and recorded_at>=v_from and recorded_at<p_until group by 1)t;
 return jsonb_build_object('totals',totals,'pages',pages,'groups',groups_data,'sources',sources,'placements',placements,'daily',days,'retention_days',90,'from',v_from);
end $$;
revoke all on function public.ipi_site_record(jsonb,text),public.ipi_site_summary(timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.ipi_site_record(jsonb,text),public.ipi_site_summary(timestamptz,timestamptz) to service_role;
