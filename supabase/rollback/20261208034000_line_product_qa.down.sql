begin;

drop function if exists public.claim_line_product_question(
    text, text, text, text, text, timestamptz, boolean
);
drop table if exists public.line_product_question_events;
drop table if exists public.line_accounts;

commit;
