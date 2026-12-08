begin;

drop function if exists public.add_line_cart_item_once(text, text, text, integer);
drop table if exists public.line_cart_mutations;
grant execute on function public.add_line_cart_item(text, text, integer)
    to service_role;

commit;
