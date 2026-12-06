create role anon; create role authenticated; create role service_role bypassrls;
create schema ipi_payment_private;grant usage on schema ipi_payment_private to service_role;
create table ipi_payment_private.requests(order_id uuid primary key,payload_hash text not null,ip_hash text not null,state text not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now());
grant all on ipi_payment_private.requests to service_role;
create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
