-- Opt-in trusted device sessions. Existing 12-hour sessions are not extended.
-- A longer session is issued only after the existing one-use Telegram OTP succeeds.
create or replace function public.ipi_shop_admin_verify_device(p_id uuid,p_hash text,p_session_hash text,p_remember boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if not public.ipi_shop_admin_verify(p_id,p_hash,p_session_hash) then return false;end if;
 if p_remember is true then
  update ipi_payment_private.admin_sessions set expires_at=created_at+interval '30 days' where token_hash=p_session_hash;
 end if;
 return true;
end $$;
revoke all on function public.ipi_shop_admin_verify_device(uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.ipi_shop_admin_verify_device(uuid,text,text,boolean) to service_role;
