begin;

create table public.line_commerce_mutations (
    webhook_event_id text not null
        references public.line_product_question_events (webhook_event_id)
        on delete cascade,
    operation text not null check (operation in ('ADD', 'REMOVE')),
    sku text not null
        check (
            sku = upper(btrim(sku))
            and char_length(sku) between 1 and 64
        ),
    line_account_id uuid not null
        references public.line_accounts (id) on delete cascade,
    requested_quantity_cartons integer not null
        check (requested_quantity_cartons between 1 and 99),
    outcome text not null
        check (
            outcome in (
                'ADDED',
                'UPDATED',
                'REMOVED',
                'NOT_FOUND',
                'PRODUCT_UNAVAILABLE',
                'INSUFFICIENT_STOCK'
            )
        ),
    cart_id uuid references public.line_carts (id) on delete set null,
    product_name text,
    item_quantity_cartons integer,
    cart_quantity_cartons bigint,
    cart_total_thb numeric,
    created_at timestamptz not null default now(),
    primary key (webhook_event_id, operation, sku),
    check (item_quantity_cartons is null or item_quantity_cartons > 0),
    check (cart_quantity_cartons is null or cart_quantity_cartons >= 0),
    check (cart_total_thb is null or cart_total_thb >= 0)
);

create index line_commerce_mutations_account_created_idx
    on public.line_commerce_mutations (line_account_id, created_at desc);

alter table public.line_commerce_mutations enable row level security;
revoke all on public.line_commerce_mutations from public, anon, authenticated;
grant all on public.line_commerce_mutations to service_role;

create function public.change_line_cart_item_once(
    p_webhook_event_id text,
    p_line_user_id text,
    p_operation text,
    p_sku text,
    p_quantity_cartons integer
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
    normalized_operation text := upper(btrim(coalesce(p_operation, '')));
    normalized_sku text := upper(btrim(coalesce(p_sku, '')));
    saved_result record;
    action_result record;
    active_cart_id uuid;
    resolved_product_id bigint;
    current_quantity integer;
    new_quantity integer;
    resolved_product_name text;
    total_quantity bigint := 0;
    total_thb numeric := 0;
begin
    if normalized_operation not in ('ADD', 'REMOVE')
       or char_length(normalized_sku) > 64
       or normalized_sku !~ '^IRIS-[A-Z0-9]+(-[A-Z0-9]+)*$'
       or p_quantity_cartons is null
       or p_quantity_cartons not between 1 and 99 then
        raise exception using
            errcode = '22023',
            message = 'invalid LINE cart change';
    end if;

    account_id := private.line_account_for_webhook(
        p_webhook_event_id,
        p_line_user_id
    );

    perform pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            p_webhook_event_id || ':' || normalized_operation || ':' || normalized_sku,
            0
        )
    );

    select
        mutation.outcome,
        mutation.cart_id,
        mutation.sku,
        mutation.product_name,
        mutation.item_quantity_cartons,
        mutation.cart_quantity_cartons,
        mutation.cart_total_thb
    into saved_result
    from public.line_commerce_mutations as mutation
    where mutation.webhook_event_id = p_webhook_event_id
      and mutation.operation = normalized_operation
      and mutation.sku = normalized_sku;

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

    if normalized_operation = 'ADD' then
        select *
        into action_result
        from public.add_line_cart_item(
            p_line_user_id,
            normalized_sku,
            p_quantity_cartons
        );
    else
        select
            cart.id,
            product.id,
            product.sku,
            product.name,
            item.quantity_cartons
        into
            active_cart_id,
            resolved_product_id,
            normalized_sku,
            resolved_product_name,
            current_quantity
        from public.line_carts as cart
        join public.line_cart_items as item on item.cart_id = cart.id
        join public.products as product on product.id = item.product_id
        where cart.line_account_id = account_id
          and cart.status = 'active'
          and lower(product.sku) = lower(normalized_sku)
        for update of cart, item, product;

        if not found then
            select cart.id
            into active_cart_id
            from public.line_carts as cart
            where cart.line_account_id = account_id
              and cart.status = 'active';

            if active_cart_id is not null then
                select
                    coalesce(sum(item.quantity_cartons), 0)::bigint,
                    coalesce(
                        sum(item.quantity_cartons * product.price_per_carton),
                        0
                    )::numeric
                into total_quantity, total_thb
                from public.line_cart_items as item
                join public.products as product on product.id = item.product_id
                where item.cart_id = active_cart_id;
            end if;

            select
                'NOT_FOUND'::text as outcome,
                active_cart_id as cart_id,
                normalized_sku as sku,
                null::text as product_name,
                null::integer as item_quantity_cartons,
                total_quantity as cart_quantity_cartons,
                total_thb as cart_total_thb
            into action_result;
        else
            new_quantity := greatest(current_quantity - p_quantity_cartons, 0);
            if new_quantity = 0 then
                delete from public.line_cart_items as item
                where item.cart_id = active_cart_id
                  and item.product_id = resolved_product_id;
            else
                update public.line_cart_items as item
                set quantity_cartons = new_quantity,
                    updated_at = now()
                where item.cart_id = active_cart_id
                  and item.product_id = resolved_product_id;
            end if;

            update public.line_carts
            set updated_at = now()
            where id = active_cart_id;

            select
                coalesce(sum(item.quantity_cartons), 0)::bigint,
                coalesce(
                    sum(item.quantity_cartons * product.price_per_carton),
                    0
                )::numeric
            into total_quantity, total_thb
            from public.line_cart_items as item
            join public.products as product on product.id = item.product_id
            where item.cart_id = active_cart_id;

            select
                case
                    when new_quantity = 0 then 'REMOVED'
                    else 'UPDATED'
                end::text as outcome,
                active_cart_id as cart_id,
                normalized_sku as sku,
                resolved_product_name as product_name,
                case
                    when new_quantity = 0 then null
                    else new_quantity
                end::integer as item_quantity_cartons,
                total_quantity as cart_quantity_cartons,
                total_thb as cart_total_thb
            into action_result;
        end if;
    end if;

    insert into public.line_commerce_mutations (
        webhook_event_id,
        operation,
        sku,
        line_account_id,
        requested_quantity_cartons,
        outcome,
        cart_id,
        product_name,
        item_quantity_cartons,
        cart_quantity_cartons,
        cart_total_thb
    )
    values (
        p_webhook_event_id,
        normalized_operation,
        action_result.sku,
        account_id,
        p_quantity_cartons,
        action_result.outcome,
        action_result.cart_id,
        action_result.product_name,
        action_result.item_quantity_cartons,
        action_result.cart_quantity_cartons,
        action_result.cart_total_thb
    );

    return query select
        action_result.outcome::text,
        action_result.cart_id::uuid,
        action_result.sku::text,
        action_result.product_name::text,
        action_result.item_quantity_cartons::integer,
        action_result.cart_quantity_cartons::bigint,
        action_result.cart_total_thb::numeric;
end
$$;

create function public.checkout_line_cart_once(
    p_webhook_event_id text,
    p_line_user_id text,
    p_confirmed boolean
)
returns table (
    outcome text,
    order_id uuid,
    order_number text,
    order_total_thb numeric,
    order_placed_at timestamptz,
    payment_method text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    account_id uuid;
    checkout_request_id uuid;
    address_row public.line_shipping_addresses%rowtype;
    order_result record;
    saved_order record;
begin
    account_id := private.line_account_for_webhook(
        p_webhook_event_id,
        p_line_user_id
    );
    checkout_request_id := (
        pg_catalog.md5('IRIS-LINE-CHECKOUT:' || p_webhook_event_id)
    )::uuid;

    select
        order_row.id,
        order_row.order_number,
        order_row.grand_total_thb,
        order_row.placed_at,
        order_row.payment_method
    into saved_order
    from public.line_order_requests as request
    join public.orders as order_row on order_row.id = request.order_id
    where request.request_id = checkout_request_id
      and request.line_account_id = account_id;

    if found then
        return query select
            'CREATED'::text,
            saved_order.id::uuid,
            saved_order.order_number::text,
            saved_order.grand_total_thb::numeric,
            saved_order.placed_at::timestamptz,
            saved_order.payment_method::text;
        return;
    end if;

    if not exists (
        select 1
        from public.line_carts as cart
        join public.line_cart_items as item on item.cart_id = cart.id
        where cart.line_account_id = account_id
          and cart.status = 'active'
    ) then
        return query select
            'EMPTY_CART'::text,
            null::uuid,
            null::text,
            null::numeric,
            null::timestamptz,
            null::text;
        return;
    end if;

    select *
    into address_row
    from public.line_shipping_addresses as address
    where address.line_account_id = account_id;

    if not found then
        return query select
            'ADDRESS_REQUIRED'::text,
            null::uuid,
            null::text,
            null::numeric,
            null::timestamptz,
            null::text;
        return;
    end if;

    if p_confirmed is distinct from true then
        return query select
            'CONFIRMATION_REQUIRED'::text,
            null::uuid,
            null::text,
            null::numeric,
            null::timestamptz,
            null::text;
        return;
    end if;

    select *
    into order_result
    from public.create_line_order_from_cart(
        p_line_user_id,
        checkout_request_id,
        address_row.recipient_name,
        address_row.phone,
        address_row.address_line1,
        address_row.address_line2,
        address_row.subdistrict,
        address_row.district,
        address_row.province,
        address_row.postal_code,
        null
    );

    return query select
        order_result.outcome::text,
        order_result.order_id::uuid,
        order_result.order_number::text,
        order_result.order_total_thb::numeric,
        order_result.order_placed_at::timestamptz,
        case
            when order_result.outcome = 'CREATED' then 'cod'
            else null
        end::text;
end
$$;

revoke all on function public.change_line_cart_item_once(
    text, text, text, text, integer
) from public, anon, authenticated;
revoke all on function public.checkout_line_cart_once(text, text, boolean)
    from public, anon, authenticated;

grant execute on function public.change_line_cart_item_once(
    text, text, text, text, integer
) to service_role;
grant execute on function public.checkout_line_cart_once(text, text, boolean)
    to service_role;

commit;
