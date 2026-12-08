-- Isolated CI-only stand-in for Vault's SQL interface. No real credentials.
create schema vault;
create table vault.secrets(id uuid primary key default gen_random_uuid(),name text unique,secret text,description text);
create view vault.decrypted_secrets with(security_invoker=true)as select id,name,secret as decrypted_secret from vault.secrets;
grant usage on schema vault to service_role;
grant all on vault.secrets,vault.decrypted_secrets to service_role;
create function vault.create_secret(s text,n text,d text,k uuid default null)returns uuid language sql as $$insert into vault.secrets(secret,name,description)values(s,n,d)returning id$$;
create function vault.update_secret(i uuid,s text,n text,d text)returns void language sql as $$update vault.secrets set secret=s,name=n,description=d where id=i$$;
grant execute on all functions in schema vault to service_role;
