begin;

drop function public.save_line_conversation_context(
    text, text, text[], text, text
);
drop function public.get_line_conversation_context(text, text);
drop function public.save_line_shipping_address(
    text, text, text, text, text, text, text, text, text, text
);
drop function public.get_line_shipping_address(text, text);
drop function private.line_account_for_webhook(text, text);

drop table public.line_conversation_states;
drop table public.line_shipping_addresses;

commit;
