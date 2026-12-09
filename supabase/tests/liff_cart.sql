\set ON_ERROR_STOP on

begin;

do $$
begin
    if to_regprocedure('public.ensure_line_account(text)') is null
       or to_regprocedure('public.get_line_cart(text)') is null
       or to_regprocedure('public.set_line_cart_item_quantity(text,text,integer)') is null then
        raise exception 'LIFF cart RPC schema is incomplete';
    end if;
end
$$;

insert into public.products (
    sku,
    name,
    search_keywords,
    package_size,
    price_per_carton,
    stock_cartons,
    is_active
)
values
    ('IRIS-LIFF-TEA', 'ชาทดสอบ LIFF', 'liff tea', '24 ขวดต่อลัง', 150.00, 3, true),
    ('IRIS-LIFF-OFF', 'สินค้าปิด LIFF', 'liff inactive', '12 ชิ้นต่อลัง', 90.00, 5, false),
    ('IRIS-LIFF-OTHER', 'สินค้าอีกบัญชี', 'liff other', null, 75.00, 10, true);

set role service_role;

do $$
declare
    first_account_id uuid;
    repeated_account_id uuid;
    other_account_id uuid;
    first_cart_id uuid;
    other_cart_id uuid;
    result record;
begin
    first_account_id := public.ensure_line_account(
        'U44444444444444444444444444444444'
    );
    repeated_account_id := public.ensure_line_account(
        'U44444444444444444444444444444444'
    );
    other_account_id := public.ensure_line_account(
        'U55555555555555555555555555555555'
    );

    if first_account_id is null
       or first_account_id <> repeated_account_id
       or first_account_id = other_account_id then
        raise exception 'LINE account upsert is not stable';
    end if;

    insert into public.line_carts (line_account_id)
    values (first_account_id)
    returning id into first_cart_id;

    insert into public.line_carts (line_account_id)
    values (other_account_id)
    returning id into other_cart_id;

    insert into public.line_cart_items (cart_id, product_id, quantity_cartons)
    select first_cart_id, product.id, 1
    from public.products as product
    where product.sku in ('IRIS-LIFF-TEA', 'IRIS-LIFF-OFF');

    insert into public.line_cart_items (cart_id, product_id, quantity_cartons)
    select other_cart_id, product.id, 4
    from public.products as product
    where product.sku = 'IRIS-LIFF-OTHER';

    if (select count(*) from public.get_line_cart(
        'U44444444444444444444444444444444'
    )) <> 2 then
        raise exception 'first LINE user cannot read own cart';
    end if;

    if exists (
        select 1
        from public.get_line_cart('U44444444444444444444444444444444')
        where sku = 'IRIS-LIFF-OTHER'
    ) then
        raise exception 'first LINE user can read another account cart';
    end if;

    if not exists (
        select 1
        from public.get_line_cart('U44444444444444444444444444444444')
        where sku = 'IRIS-LIFF-TEA'
          and product_name = 'ชาทดสอบ LIFF'
          and package_size = '24 ขวดต่อลัง'
          and unit_price_thb = 150.00
          and quantity_cartons = 1
          and stock_cartons = 3
          and is_available
          and line_total_thb = 150.00
    ) then
        raise exception 'cart read shape or totals are invalid';
    end if;

    select * into result
    from public.set_line_cart_item_quantity(
        'U44444444444444444444444444444444',
        'iris-liff-tea',
        2
    );

    if result.outcome <> 'UPDATED'
       or result.item_quantity_cartons <> 2
       or result.cart_quantity_cartons <> 3
       or result.cart_total_thb <> 390.00 then
        raise exception 'quantity update returned invalid totals: %', row_to_json(result);
    end if;

    select * into result
    from public.set_line_cart_item_quantity(
        'U44444444444444444444444444444444',
        'IRIS-LIFF-TEA',
        4
    );

    if result.outcome <> 'INSUFFICIENT_STOCK'
       or (select quantity_cartons from public.line_cart_items
           where cart_id = first_cart_id
             and product_id = (
                select id from public.products where sku = 'IRIS-LIFF-TEA'
             )) <> 2 then
        raise exception 'insufficient-stock update changed the item';
    end if;

    select * into result
    from public.set_line_cart_item_quantity(
        'U44444444444444444444444444444444',
        'IRIS-LIFF-OFF',
        2
    );

    if result.outcome <> 'PRODUCT_UNAVAILABLE' then
        raise exception 'inactive product update unexpectedly succeeded';
    end if;

    select * into result
    from public.set_line_cart_item_quantity(
        'U44444444444444444444444444444444',
        'IRIS-LIFF-OFF',
        0
    );

    if result.outcome <> 'REMOVED'
       or result.cart_quantity_cartons <> 2
       or result.cart_total_thb <> 300.00 then
        raise exception 'removal returned invalid totals: %', row_to_json(result);
    end if;

    select * into result
    from public.set_line_cart_item_quantity(
        'U44444444444444444444444444444444',
        'IRIS-LIFF-MISSING',
        0
    );

    if result.outcome <> 'REMOVED'
       or result.cart_quantity_cartons <> 2 then
        raise exception 'removing a missing item must be idempotent';
    end if;

    select * into result
    from public.set_line_cart_item_quantity(
        'U44444444444444444444444444444444',
        'IRIS-LIFF-MISSING',
        1
    );

    if result.outcome <> 'NOT_FOUND' then
        raise exception 'updating a missing item must return NOT_FOUND';
    end if;

    if (select stock_cartons from public.products where sku = 'IRIS-LIFF-TEA') <> 3 then
        raise exception 'cart editing changed product inventory';
    end if;
end
$$;

reset role;

do $$
begin
    if has_function_privilege('anon', 'public.ensure_line_account(text)', 'execute')
       or has_function_privilege('authenticated', 'public.ensure_line_account(text)', 'execute')
       or has_function_privilege('anon', 'public.get_line_cart(text)', 'execute')
       or has_function_privilege('authenticated', 'public.get_line_cart(text)', 'execute')
       or has_function_privilege(
            'anon',
            'public.set_line_cart_item_quantity(text,text,integer)',
            'execute'
       )
       or has_function_privilege(
            'authenticated',
            'public.set_line_cart_item_quantity(text,text,integer)',
            'execute'
       ) then
        raise exception 'LIFF cart RPCs must be server-only';
    end if;
end
$$;

rollback;
