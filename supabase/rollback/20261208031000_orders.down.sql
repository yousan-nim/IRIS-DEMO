begin;

drop table if exists public.stock_movements;
drop table if exists public.order_status_history;
drop table if exists public.order_items;
drop table if exists public.order_addresses;
drop table if exists public.orders;

drop function if exists private.can_read_order(uuid);
drop function if exists private.next_order_number();
drop sequence if exists public.order_number_seq;

commit;
