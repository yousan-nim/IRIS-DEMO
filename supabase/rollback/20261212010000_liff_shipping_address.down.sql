begin;

drop function if exists public.save_line_shipping_address_for_liff(
    text, text, text, text, text, text, text, text, text
);
drop function if exists public.get_line_shipping_address_for_liff(text);

commit;
