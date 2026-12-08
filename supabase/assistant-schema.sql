-- Public support knowledge only; admin/session/order data is never part of AI context.
create table ipi_payment_private.ai_settings(id boolean primary key default true check(id),enabled boolean not null default false,doctrine text not null default 'Jawab singkat dan ramah dalam bahasa pengunjung. Bantu memilih produk sesuai kebutuhan. Jelaskan keterbatasan. Jangan memaksa membeli.' check(length(doctrine)<=3000),daily_limit integer not null default 100 check(daily_limit between 1 and 1000),monthly_limit integer not null default 1000 check(monthly_limit between 1 and 10000),version integer not null default 1);
insert into ipi_payment_private.ai_settings(id)values(true);
create table ipi_payment_private.ai_knowledge(id uuid primary key default gen_random_uuid(),question text not null check(length(question)between 3 and 180),keywords text not null default '' check(length(keywords)<=500),answer text not null check(length(answer)between 3 and 2500),kind text not null check(kind in('faq','guide')),published boolean not null default false,archived boolean not null default false,version integer not null default 1,updated_at timestamptz not null default now());
create table ipi_payment_private.ai_requests(id uuid primary key,session_hash text not null,ip_hash text not null,question text not null check(length(question)<=800),answer text not null default '' check(length(answer)<=3000),source text not null default '',state text not null default 'pending' check(state in('pending','done')),ai_called boolean not null default false,input_tokens integer not null default 0,output_tokens integer not null default 0,created_at timestamptz not null default now());
create index on ipi_payment_private.ai_requests(created_at);
create index on ipi_payment_private.ai_requests(ip_hash,created_at);
create index on ipi_payment_private.ai_requests(session_hash,created_at);
alter table ipi_payment_private.ai_settings enable row level security;
alter table ipi_payment_private.ai_knowledge enable row level security;
alter table ipi_payment_private.ai_requests enable row level security;
revoke all on ipi_payment_private.ai_settings,ipi_payment_private.ai_knowledge,ipi_payment_private.ai_requests from public,anon,authenticated;
grant select,insert,update,delete on ipi_payment_private.ai_settings,ipi_payment_private.ai_knowledge,ipi_payment_private.ai_requests to service_role;
create function public.ipi_ai_admin(p_action text,p_data jsonb default '{}')returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_id uuid;v_key uuid;v_count integer;r ipi_payment_private.ai_settings;begin
 if p_action='get' then
 select * into r from ipi_payment_private.ai_settings where id;
 return jsonb_build_object('settings',to_jsonb(r),'key_configured',exists(select 1 from vault.secrets where name='ipi_shop_deepseek_key'),'entries',coalesce((select jsonb_agg(k order by k.archived,k.updated_at desc)from ipi_payment_private.ai_knowledge k),'[]'),'unanswered',coalesce((select jsonb_agg(x)from(select question,created_at,source from ipi_payment_private.ai_requests where source='unanswered' order by created_at desc limit 30)x),'[]'),'usage',jsonb_build_object('today',(select count(*)from ipi_payment_private.ai_requests where ai_called and (created_at at time zone 'Asia/Jakarta')::date=(now()at time zone 'Asia/Jakarta')::date),'month',(select count(*)from ipi_payment_private.ai_requests where ai_called and date_trunc('month',created_at at time zone 'Asia/Jakarta')=date_trunc('month',now()at time zone 'Asia/Jakarta'))));
 elsif p_action='settings' then
 update ipi_payment_private.ai_settings set enabled=(p_data->>'enabled')::boolean,doctrine=p_data->>'doctrine',daily_limit=(p_data->>'daily_limit')::integer,monthly_limit=(p_data->>'monthly_limit')::integer,version=version+1 where id and version=(p_data->>'version')::integer;
 if not found then return jsonb_build_object('conflict',true);end if;
 elsif p_action='save' then
 v_id:=nullif(p_data->>'id','')::uuid;
 if v_id is null then
 perform pg_advisory_xact_lock(741905043);
 select count(*)into v_count from ipi_payment_private.ai_knowledge;if v_count>=100 then raise exception 'knowledge_limit';end if;
 insert into ipi_payment_private.ai_knowledge(question,keywords,answer,kind,published)values(p_data->>'question',p_data->>'keywords',p_data->>'answer',p_data->>'kind',(p_data->>'published')::boolean);
 else
 update ipi_payment_private.ai_knowledge set question=p_data->>'question',keywords=p_data->>'keywords',answer=p_data->>'answer',kind=p_data->>'kind',published=(p_data->>'published')::boolean,version=version+1,updated_at=now()where id=v_id and version=(p_data->>'version')::integer;
 if not found then return jsonb_build_object('conflict',true);end if;
 end if;
 elsif p_action='archive' then
 update ipi_payment_private.ai_knowledge set archived=(p_data->>'archived')::boolean,version=version+1,updated_at=now()where id=(p_data->>'id')::uuid and version=(p_data->>'version')::integer;
 if not found then return jsonb_build_object('conflict',true);end if;
 elsif p_action='key' then
 if (p_data->>'key')!~'^sk-[A-Za-z0-9_-]{16,200}$' then raise exception 'invalid_key';end if;
 perform pg_advisory_xact_lock(741905040);
 select id into v_key from vault.secrets where name='ipi_shop_deepseek_key';
 if v_key is null then perform vault.create_secret(p_data->>'key','ipi_shop_deepseek_key','IPI public product assistant only');
 else perform vault.update_secret(v_key,p_data->>'key','ipi_shop_deepseek_key','IPI public product assistant only');end if;
 else raise exception 'invalid_action';end if;
 return jsonb_build_object('saved',true);
end $$;
create function public.ipi_ai_context(p_session text,p_ip text)returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('settings',(select to_jsonb(s)from ipi_payment_private.ai_settings s where id),'key',(select decrypted_secret from vault.decrypted_secrets where name='ipi_shop_deepseek_key'),'entries',coalesce((select jsonb_agg(k)from(select id,question,keywords,answer,kind from ipi_payment_private.ai_knowledge where published and not archived order by updated_at desc limit 100)k),'[]'),'history',coalesce((select jsonb_agg(x order by x.created_at)from(select question,answer,created_at from ipi_payment_private.ai_requests where session_hash=p_session and ip_hash=p_ip and state='done' and source in('ai','faq','guide','catalog')and created_at>now()-interval '30 minutes' order by created_at desc limit 2)x),'[]'));
$$;
create function public.ipi_ai_reserve(p_id uuid,p_session text,p_ip text,p_question text)returns jsonb language plpgsql security invoker set search_path='' as $$
declare r ipi_payment_private.ai_requests;begin
 perform pg_advisory_xact_lock(741905041);
 select * into r from ipi_payment_private.ai_requests where id=p_id;
 if found then
 if r.session_hash<>p_session or r.ip_hash<>p_ip or r.question<>p_question then return '{"state":"conflict"}';end if;
 if r.state='done' then return jsonb_build_object('state','cached','answer',r.answer,'source',r.source);end if;
 return '{"state":"busy"}';end if;
 if(select count(*)from ipi_payment_private.ai_requests where ip_hash=p_ip and created_at>now()-interval '1 minute')>=5
 or(select count(*)from ipi_payment_private.ai_requests where session_hash=p_session and created_at>now()-interval '1 day')>=20
 or(select count(*)from ipi_payment_private.ai_requests where ip_hash=p_ip and created_at>now()-interval '1 day')>=100
 or(select count(*)from ipi_payment_private.ai_requests where created_at>now()-interval '1 day')>=2000
 or exists(select 1 from ipi_payment_private.ai_requests where ip_hash=p_ip and state='pending' and created_at>now()-interval '45 seconds')then return '{"state":"limited"}';end if;
 insert into ipi_payment_private.ai_requests(id,session_hash,ip_hash,question)values(p_id,p_session,p_ip,p_question);
 delete from ipi_payment_private.ai_requests where created_at<now()-interval '32 days';
 return '{"state":"reserved"}';
end $$;
create function public.ipi_ai_begin_model(p_id uuid)returns boolean language plpgsql security invoker set search_path='' as $$
declare s ipi_payment_private.ai_settings;begin
 perform pg_advisory_xact_lock(741905042);
 select * into s from ipi_payment_private.ai_settings where id;
 if not s.enabled or not exists(select 1 from vault.secrets where name='ipi_shop_deepseek_key')then return false;end if;
 if(select count(*)from ipi_payment_private.ai_requests where ai_called and(created_at at time zone 'Asia/Jakarta')::date=(now()at time zone 'Asia/Jakarta')::date)>=s.daily_limit
 or(select count(*)from ipi_payment_private.ai_requests where ai_called and date_trunc('month',created_at at time zone 'Asia/Jakarta')=date_trunc('month',now()at time zone 'Asia/Jakarta'))>=s.monthly_limit then return false;end if;
 update ipi_payment_private.ai_requests set ai_called=true where id=p_id and state='pending' and not ai_called and created_at>now()-interval '45 seconds';return found;
end $$;
create function public.ipi_ai_finish(p_id uuid,p_answer text,p_source text,p_input integer default 0,p_output integer default 0)returns void language sql security invoker set search_path='' as $$
 update ipi_payment_private.ai_requests set state='done',answer=left(p_answer,3000),source=p_source,input_tokens=greatest(0,p_input),output_tokens=greatest(0,p_output)where id=p_id and state='pending';
$$;
do $$declare r record;begin
 for r in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in('ipi_ai_admin','ipi_ai_context','ipi_ai_reserve','ipi_ai_begin_model','ipi_ai_finish')loop
 execute format('revoke all on function %s from public,anon,authenticated',r.signature);execute format('grant execute on function %s to service_role',r.signature);
 end loop;
end $$;
insert into ipi_payment_private.ai_knowledge(question,keywords,answer,kind,published)values
('Apa itu IPI Digital?','ipi;produk;pilih produk;rekomendasi','IPI Digital menyediakan prompt AI, data dan panduan AI trading, EA MT5, indikator TradingView XAU, dan layanan Autotrade n8n. Pilih berdasarkan kebutuhan, baca detail serta persyaratannya sebelum membeli.','faq',true),
('Apakah ada jaminan profit?','jaminan;profit;risiko;garansi;untung','Tidak ada jaminan profit. Trading mengandung risiko kehilangan modal. Produk IPI adalah alat bantu dan materi pendukung; hasil tetap dipengaruhi pasar, pengaturan, dan keputusan pengguna.','faq',true),
('Bagaimana cara membeli produk?','beli;order;bayar;pembayaran;transfer;dana;seabank;qris;usdt','Pilih produk dan baca detailnya, lalu klik Beli Sekarang. Isi kontak, pilih metode pembayaran yang tersedia, transfer sesuai instruksi, kemudian unggah bukti. Admin memeriksa dana masuk. Chat ini tidak dapat menyetujui atau mengecek pembayaran pribadi.','faq',true),
('Bagaimana mengecek pembayaran atau meminta bantuan?','bukti;gagal;failed;fetch;refund;pengiriman;kontak;admin;belum masuk','Untuk pemeriksaan pembayaran, pengiriman, refund, atau kendala akun pribadi, hubungi admin melalui tombol Hubungi Admin. Jangan kirim bukti pembayaran, nomor rekening, kode login, atau data pribadi ke chat ini. Kebijakan khusus perlu dikonfirmasi kepada admin.','faq',true),
('Apa itu EA dan VPS?','ea;vps;mt5;metatrader;pc;komputer;menyala;bot','EA adalah program otomatis di MetaTrader. Agar EA dapat bekerja, terminal MT5 perlu berjalan dan terhubung sesuai kebutuhan EA. VPS adalah komputer server jarak jauh yang dapat membantu menjalankannya. Kesesuaian perangkat, broker, modal, dan pengaturan tiap EA perlu diperiksa pada detail produk atau ditanyakan kepada admin.','guide',true),
('Apa itu Prompt AI Neurobro?','neurobro;prompt;pemula;tanpa chart','Prompt AI Neurobro adalah instruksi siap pakai untuk membantu Neurobro AI menyusun analisa trading. Pada produk ini prompt dapat disalin tanpa mengunggah gambar chart. Tetap periksa hasil analisa dan risiko; jangan menganggapnya sebagai jaminan hasil.','guide',true),
('Apa isi Data Doktrin Prompting dan Latih Claude Sniper Entry?','data;doktrin;prompting;claude;chatgpt;sniper;candle;dataset','Data + Doktrin + Prompting memuat dataset 400.000 candle dan panduan bertahap untuk analisa berbasis data. Latih Claude Sniper Entry menyediakan paket data dan metodologi dengan 1 juta candle untuk analisa yang lebih terstruktur. Lihat halaman masing-masing produk untuk rincian paket.','guide',true),
('Apa pilihan EA MT5?','martingale;breakout;ea mt5','Produk EA MT5 tersedia dalam pilihan EA Martingale dan EA Breakout Strategy. Masing-masing memiliki pendekatan serta risiko berbeda. Baca pilihan produk dan diskusikan kebutuhan modal, broker, serta pengaturannya dengan admin sebelum membeli.','guide',true),
('Apa itu Indikator TradingView XAU?','indikator;tradingview;xau;emas','Indikator TradingView XAU membantu melihat area penting, potensi reaksi harga, dan arah analisa XAU/USD pada chart. Indikator adalah alat bantu membaca chart; jangan menyamakannya dengan jaminan sinyal atau keuntungan.','guide',true),
('Apa itu Autotrade n8n?','n8n;autotrade;otomasi;automation;agent','Autotrade n8n adalah layanan sistem AI Agent trading otomatis di MT5 yang dibangun melalui n8n, dengan pendampingan personal. Hubungi admin untuk membahas lingkup pekerjaan dan kebutuhan sebelum membeli.','guide',true),
('Apakah ada grup gratis?','grup;group;telegram;gratis;free;challenge;signaler','Ada grup Challenge & Prompt Gratis dan Free AI Signaler. Gunakan tombol Join Grup Gratis atau bagian komunitas pada website untuk membukanya. Waspadai pihak yang mengaku admin dan meminta kode login atau menjanjikan profit pasti.','faq',true);
