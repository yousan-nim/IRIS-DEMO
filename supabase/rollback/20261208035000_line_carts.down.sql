begin;

drop function if exists public.add_line_cart_item(text, text, integer);
drop table if exists public.line_cart_items;
drop table if exists public.line_carts;

commit;
