\set ON_ERROR_STOP on

begin;

do $$
begin
    if to_regclass('public.line_carts') is null
       or to_regclass('public.line_cart_items') is null
       or to_regprocedure('public.add_line_cart_item(text,text,integer)') is null then
        raise exception 'LINE cart schema is incomplete';
    end if;
end
$$;

insert into public.line_accounts (line_user_id)
values ('U33333333333333333333333333333333');

insert into public.products (
    sku,
    name,
    search_keywords,
    price_per_carton,
    stock_cartons,
    is_active
)
values
    ('IRIS-CART-TEST', 'สินค้าทดสอบตะกร้า', 'line cart test', 125.00, 2, true),
    ('IRIS-CART-EMPTY', 'สินค้าหมดทดสอบ', 'line cart empty', 90.00, 0, true),
    ('IRIS-CART-OFF', 'สินค้าปิดทดสอบ', 'line cart inactive', 75.00, 5, false);

set role service_role;

do $$
declare
    result record;
begin
    select * into result
    from public.add_line_cart_item(
        'U33333333333333333333333333333333',
        'IRIS-CART-TEST',
        1
    );

    if result.outcome <> 'ADDED'
       or result.product_name <> 'สินค้าทดสอบตะกร้า'
       or result.item_quantity_cartons <> 1
       or result.cart_quantity_cartons <> 1
       or result.cart_total_thb <> 125.00 then
        raise exception 'first cart addition returned an invalid result: %', row_to_json(result);
    end if;

    select * into result
    from public.add_line_cart_item(
        'U33333333333333333333333333333333',
        'iris-cart-test',
        1
    );

    if result.outcome <> 'ADDED'
       or result.item_quantity_cartons <> 2
       or result.cart_quantity_cartons <> 2
       or result.cart_total_thb <> 250.00 then
        raise exception 'second cart addition did not increment the same item: %', row_to_json(result);
    end if;

    if (select count(*) from public.line_carts where status = 'active') <> 1
       or (select count(*) from public.line_cart_items) <> 1 then
        raise exception 'LINE account must have one active cart and one cart item';
    end if;

    select * into result
    from public.add_line_cart_item(
        'U33333333333333333333333333333333',
        'IRIS-CART-TEST',
        1
    );

    if result.outcome <> 'INSUFFICIENT_STOCK' then
        raise exception 'quantity above stock must be rejected: %', row_to_json(result);
    end if;

    if (select quantity_cartons from public.line_cart_items) <> 2 then
        raise exception 'failed stock check changed the cart item';
    end if;

    select * into result
    from public.add_line_cart_item(
        'U33333333333333333333333333333333',
        'IRIS-CART-EMPTY',
        1
    );

    if result.outcome <> 'INSUFFICIENT_STOCK'
       or exists (
            select 1
            from public.line_cart_items as item
            join public.products as product on product.id = item.product_id
            where product.sku = 'IRIS-CART-EMPTY'
       ) then
        raise exception 'out-of-stock product mutated the cart';
    end if;

    select * into result
    from public.add_line_cart_item(
        'U33333333333333333333333333333333',
        'IRIS-CART-OFF',
        1
    );

    if result.outcome <> 'PRODUCT_UNAVAILABLE'
       or exists (
            select 1
            from public.line_cart_items as item
            join public.products as product on product.id = item.product_id
            where product.sku = 'IRIS-CART-OFF'
       ) then
        raise exception 'inactive product mutated the cart';
    end if;

    if (select stock_cartons from public.products where sku = 'IRIS-CART-TEST') <> 2 then
        raise exception 'adding to a cart must not reserve or decrement stock';
    end if;

    begin
        insert into public.line_carts (line_account_id)
        select id from public.line_accounts
        where line_user_id = 'U33333333333333333333333333333333';
        raise exception 'second active cart unexpectedly succeeded';
    exception
        when unique_violation then null;
    end;
end
$$;

reset role;

do $$
begin
    if has_table_privilege('anon', 'public.line_carts', 'select')
       or has_table_privilege('authenticated', 'public.line_carts', 'select')
       or has_table_privilege('anon', 'public.line_cart_items', 'select')
       or has_table_privilege('authenticated', 'public.line_cart_items', 'select') then
        raise exception 'LINE cart tables must be server-only';
    end if;

    if has_function_privilege(
        'anon',
        'public.add_line_cart_item(text,text,integer)',
        'execute'
    ) or has_function_privilege(
        'authenticated',
        'public.add_line_cart_item(text,text,integer)',
        'execute'
    ) then
        raise exception 'LINE cart RPC must be server-only';
    end if;
end
$$;

rollback;
