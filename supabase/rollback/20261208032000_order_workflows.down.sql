begin;

drop trigger if exists order_items_refresh_subtotal on public.order_items;
drop trigger if exists order_items_prepare_write on public.order_items;
drop trigger if exists order_addresses_prepare_write on public.order_addresses;
drop trigger if exists orders_guard_delete on public.orders;
drop trigger if exists orders_log_status on public.orders;
drop trigger if exists orders_prepare_update on public.orders;
drop trigger if exists orders_prepare_insert on public.orders;

drop function if exists private.guard_order_delete();
drop function if exists private.log_order_status();
drop function if exists private.prepare_order_update();
drop function if exists private.recalculate_order_subtotal();
drop function if exists private.prepare_order_item();
drop function if exists private.prepare_order_address();
drop function if exists private.prepare_order_insert();

commit;
