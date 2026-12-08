begin;

create table public.line_cart_mutations (
    webhook_event_id text primary key
        references public.line_product_question_events (webhook_event_id)
        on delete cascade,
    line_account_id uuid not null
        references public.line_accounts (id) on delete cascade,
    outcome text not null
        check (outcome in ('ADDED', 'PRODUCT_UNAVAILABLE', 'INSUFFICIENT_STOCK')),
    cart_id uuid references public.line_carts (id) on delete set null,
    sku text not null
        check (
            sku = upper(btrim(sku))
            and char_length(sku) between 1 and 64
        ),
    product_name text,
    item_quantity_cartons integer,
    cart_quantity_cartons bigint,
    cart_total_thb numeric,
    created_at timestamptz not null default now(),
    check (
        (outcome = 'ADDED'
            and cart_id is not null
            and product_name is not null
            and item_quantity_cartons > 0
            and cart_quantity_cartons > 0
            and cart_total_thb >= 0)
        or (outcome = 'PRODUCT_UNAVAILABLE'
            and product_name is null)
        or (outcome = 'INSUFFICIENT_STOCK'
            and product_name is not null)
    )
);

create index line_cart_mutations_account_created_idx
    on public.line_cart_mutations (line_account_id, created_at desc);

alter table public.line_cart_mutations enable row level security;
revoke all on public.line_cart_mutations from public, anon, authenticated;
grant all on public.line_cart_mutations to service_role;

revoke execute on function public.add_line_cart_item(text, text, integer)
    from service_role;

create function public.add_line_cart_item_once(
    p_webhook_event_id text,
    p_line_user_id text,
    p_sku text,
    p_quantity_cartons integer default 1
)
returns table (
    outcome text,
    cart_id uuid,
    sku text,
    product_name text,
    item_quantity_cartons integer,
    cart_quantity_cartons bigint,
    cart_total_thb numeric
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    account_id uuid;
    saved_result record;
begin
    if p_webhook_event_id is null
       or char_length(p_webhook_event_id) not between 1 and 64 then
        raise exception using
            errcode = '22023',
            message = 'invalid webhook event ID';
    end if;

    perform pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(p_webhook_event_id, 0)
    );

    select event.line_account_id
    into account_id
    from public.line_product_question_events as event
    join public.line_accounts as account on account.id = event.line_account_id
    where event.webhook_event_id = p_webhook_event_id
      and account.line_user_id = p_line_user_id;

    if not found then
        raise exception using
            errcode = '23514',
            message = 'webhook event does not belong to the LINE account';
    end if;

    select
        mutation.outcome,
        mutation.cart_id,
        mutation.sku,
        mutation.product_name,
        mutation.item_quantity_cartons,
        mutation.cart_quantity_cartons,
        mutation.cart_total_thb
    into saved_result
    from public.line_cart_mutations as mutation
    where mutation.webhook_event_id = p_webhook_event_id;

    if found then
        return query select
            saved_result.outcome::text,
            saved_result.cart_id::uuid,
            saved_result.sku::text,
            saved_result.product_name::text,
            saved_result.item_quantity_cartons::integer,
            saved_result.cart_quantity_cartons::bigint,
            saved_result.cart_total_thb::numeric;
        return;
    end if;

    select *
    into saved_result
    from public.add_line_cart_item(
        p_line_user_id,
        p_sku,
        p_quantity_cartons
    );

    insert into public.line_cart_mutations (
        webhook_event_id,
        line_account_id,
        outcome,
        cart_id,
        sku,
        product_name,
        item_quantity_cartons,
        cart_quantity_cartons,
        cart_total_thb
    )
    values (
        p_webhook_event_id,
        account_id,
        saved_result.outcome,
        saved_result.cart_id,
        saved_result.sku,
        saved_result.product_name,
        saved_result.item_quantity_cartons,
        saved_result.cart_quantity_cartons,
        saved_result.cart_total_thb
    );

    return query select
        saved_result.outcome::text,
        saved_result.cart_id::uuid,
        saved_result.sku::text,
        saved_result.product_name::text,
        saved_result.item_quantity_cartons::integer,
        saved_result.cart_quantity_cartons::bigint,
        saved_result.cart_total_thb::numeric;
end
$$;

revoke all on function public.add_line_cart_item_once(text, text, text, integer)
    from public, anon, authenticated;
grant execute on function public.add_line_cart_item_once(text, text, text, integer)
    to service_role;

commit;
