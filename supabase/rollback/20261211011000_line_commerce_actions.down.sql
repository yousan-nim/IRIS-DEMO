begin;

drop function public.checkout_line_cart_once(text, text, boolean);
drop function public.change_line_cart_item_once(
    text, text, text, text, integer
);
drop table public.line_commerce_mutations;

commit;
