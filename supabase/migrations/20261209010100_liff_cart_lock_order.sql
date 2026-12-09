begin;

create or replace function public.set_line_cart_item_quantity(
    p_line_user_id text,
    p_sku text,
    p_quantity_cartons integer
)
returns table (
    outcome text,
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
    active_cart_id uuid;
    normalized_sku text;
    target_product_id bigint;
    product_is_active boolean;
    product_stock integer;
    product_exists boolean;
    total_quantity bigint := 0;
    total_thb numeric := 0;
begin
    if p_line_user_id is null
       or p_line_user_id !~ '^U[0-9a-f]{32}$' then
        raise exception using
            errcode = '22023',
            message = 'invalid LINE user ID';
    end if;

    normalized_sku := upper(btrim(coalesce(p_sku, '')));
    if char_length(normalized_sku) > 64
       or normalized_sku !~ '^IRIS-[A-Z0-9]+(-[A-Z0-9]+)*$' then
        raise exception using
            errcode = '22023',
            message = 'invalid product SKU';
    end if;

    if p_quantity_cartons is null
       or p_quantity_cartons not between 0 and 999 then
        raise exception using
            errcode = '22023',
            message = 'quantity must be between 0 and 999 cartons';
    end if;

    -- Match add_line_cart_item's product -> cart -> item lock order so a
    -- webhook add and LIFF edit cannot wait on one another in reverse order.
    select
        product.id,
        product.is_active,
        product.stock_cartons
    into target_product_id, product_is_active, product_stock
    from public.products as product
    where lower(product.sku) = lower(normalized_sku)
    for update;
    product_exists := found;

    select account.id
    into account_id
    from public.line_accounts as account
    where account.line_user_id = p_line_user_id;

    if not found then
        return query select
            case when p_quantity_cartons = 0 then 'REMOVED' else 'NOT_FOUND' end::text,
            null::integer,
            0::bigint,
            0::numeric;
        return;
    end if;

    select cart.id
    into active_cart_id
    from public.line_carts as cart
    where cart.line_account_id = account_id
      and cart.status = 'active'
    for update;

    if not found then
        return query select
            case when p_quantity_cartons = 0 then 'REMOVED' else 'NOT_FOUND' end::text,
            null::integer,
            0::bigint,
            0::numeric;
        return;
    end if;

    if product_exists then
        perform 1
        from public.line_cart_items as item
        where item.cart_id = active_cart_id
          and item.product_id = target_product_id
        for update;
    end if;

    if not product_exists or not found then
        select
            coalesce(sum(item.quantity_cartons), 0)::bigint,
            coalesce(sum(item.quantity_cartons * product.price_per_carton), 0)::numeric
        into total_quantity, total_thb
        from public.line_cart_items as item
        join public.products as product on product.id = item.product_id
        where item.cart_id = active_cart_id;

        return query select
            case when p_quantity_cartons = 0 then 'REMOVED' else 'NOT_FOUND' end::text,
            null::integer,
            total_quantity,
            total_thb;
        return;
    end if;

    if p_quantity_cartons > 0 and not product_is_active then
        return query select
            'PRODUCT_UNAVAILABLE'::text,
            null::integer,
            null::bigint,
            null::numeric;
        return;
    end if;

    if p_quantity_cartons > product_stock then
        return query select
            'INSUFFICIENT_STOCK'::text,
            null::integer,
            null::bigint,
            null::numeric;
        return;
    end if;

    if p_quantity_cartons = 0 then
        delete from public.line_cart_items
        where cart_id = active_cart_id
          and public.line_cart_items.product_id = target_product_id;
    else
        update public.line_cart_items
        set quantity_cartons = p_quantity_cartons,
            updated_at = now()
        where cart_id = active_cart_id
          and public.line_cart_items.product_id = target_product_id;
    end if;

    update public.line_carts
    set updated_at = now()
    where id = active_cart_id;

    select
        coalesce(sum(item.quantity_cartons), 0)::bigint,
        coalesce(sum(item.quantity_cartons * product.price_per_carton), 0)::numeric
    into total_quantity, total_thb
    from public.line_cart_items as item
    join public.products as product on product.id = item.product_id
    where item.cart_id = active_cart_id;

    return query select
        case when p_quantity_cartons = 0 then 'REMOVED' else 'UPDATED' end::text,
        case when p_quantity_cartons = 0 then null else p_quantity_cartons end::integer,
        total_quantity,
        total_thb;
end
$$;

commit;
