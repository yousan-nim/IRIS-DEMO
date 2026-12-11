begin;

create or replace function public.change_line_cart_item_once(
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
    product_exists boolean := false;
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
        -- Match add_line_cart_item, LIFF quantity edits, and checkout by
        -- locking product -> cart -> item. A joined FOR UPDATE can follow a
        -- planner-dependent order and deadlock against those flows.
        select
            product.id,
            product.sku,
            product.name
        into
            resolved_product_id,
            normalized_sku,
            resolved_product_name
        from public.products as product
        where lower(product.sku) = lower(normalized_sku)
        for update;
        product_exists := found;

        select cart.id
        into active_cart_id
        from public.line_carts as cart
        where cart.line_account_id = account_id
          and cart.status = 'active'
        for update;

        if active_cart_id is not null and product_exists then
            select item.quantity_cartons
            into current_quantity
            from public.line_cart_items as item
            where item.cart_id = active_cart_id
              and item.product_id = resolved_product_id
            for update;
        end if;

        if active_cart_id is null
           or not product_exists
           or current_quantity is null then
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

revoke all on function public.change_line_cart_item_once(
    text, text, text, text, integer
) from public, anon, authenticated;
grant execute on function public.change_line_cart_item_once(
    text, text, text, text, integer
) to service_role;

commit;
