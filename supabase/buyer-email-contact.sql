alter table ipi_payment_private.orders add column whatsapp text not null default '' check(length(whatsapp)<=25);
create or replace function public.ipi_shop_record_order(p_order jsonb)returns void language sql security invoker set search_path=''as $$
 insert into ipi_payment_private.orders(order_id,product_id,product_name,customer_name,contact,whatsapp,note,method,currency,expected_amount,receipt_path,is_test)
 values((p_order->>'order_id')::uuid,p_order->>'product_id',p_order->>'product_name',p_order->>'customer_name',p_order->>'contact',coalesce(p_order->>'whatsapp',''),p_order->>'note',p_order->'method',p_order->>'currency',(p_order->>'expected_amount')::numeric,p_order->>'receipt_path',coalesce((p_order->>'is_test')::boolean,false))on conflict(order_id)do nothing;
$$;
-- Include the separate optional WhatsApp contact in private Telegram order listings.
create or replace function public.ipi_tg_orders()returns jsonb language sql stable security invoker set search_path=''as $$
 select coalesce(jsonb_agg(x),'[]')from(select order_id,product_name,customer_name,contact,whatsapp,expected_amount,currency,payment_status,version,is_test,delivered_at from ipi_payment_private.orders where payment_status='pending'or(payment_status='paid'and delivered_at is null)order by submitted_at desc limit 5)x;
$$;
revoke all on function public.ipi_shop_record_order(jsonb),public.ipi_tg_orders()from public,anon,authenticated;
grant execute on function public.ipi_shop_record_order(jsonb),public.ipi_tg_orders()to service_role;
