-- CI-only bot config. No external Telegram requests or real credentials.
select vault.create_secret('123456789:TEST_TOKEN_ONLY','ipi_shop_telegram_token','CI fixture');
select vault.create_secret('987654321','ipi_shop_telegram_chat','CI fixture');
create function public.ipi_shop_config()returns jsonb language sql stable security invoker set search_path=''as $$select jsonb_object_agg(name,decrypted_secret)from vault.decrypted_secrets where name in('ipi_shop_telegram_token','ipi_shop_telegram_chat')$$;
revoke all on function public.ipi_shop_config()from public,anon,authenticated;
grant execute on function public.ipi_shop_config()to service_role;
