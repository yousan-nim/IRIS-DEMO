\set ON_ERROR_STOP on

begin;

do $$
declare
    function_source text;
begin
    if to_regclass('public.line_commerce_mutations') is null
       or to_regprocedure(
            'public.change_line_cart_item_once(text,text,text,text,integer)'
          ) is null
       or to_regprocedure(
            'public.checkout_line_cart_once(text,text,boolean)'
          ) is null then
        raise exception 'LINE commerce action schema is incomplete';
    end if;

    select routine.prosrc
    into function_source
    from pg_catalog.pg_proc as routine
    where routine.oid = to_regprocedure(
        'public.change_line_cart_item_once(text,text,text,text,integer)'
    );

    if pg_catalog.strpos(
        function_source,
        'from public.products as product'
    ) = 0
       or pg_catalog.strpos(
            function_source,
            'from public.products as product'
       ) >= pg_catalog.strpos(
            function_source,
            'from public.line_carts as cart'
       ) then
        raise exception 'LINE cart removal does not lock product before cart';
    end if;
end
$$;

insert into public.products (
    sku,
    name,
    search_keywords,
    price_per_carton,
    stock_cartons,
    is_active
)
values (
    'IRIS-COMMERCE-WATER',
    'น้ำแร่ทดสอบ Commerce',
    'commerce water',
    180.00,
    10,
    true
);

set role service_role;

do $$
declare
    result record;
    first_order_id uuid;
begin
    perform public.claim_line_product_question(
        '01COMMERCEACTION000000000000001',
        'U11111111111111111111111111111111',
        'U88888888888888888888888888888888',
        'commerce-action-message-1',
        'เอาน้ำสองลัง',
        '2026-12-11T01:00:00Z',
        false
    );

    select * into result
    from public.change_line_cart_item_once(
        '01COMMERCEACTION000000000000001',
        'U88888888888888888888888888888888',
        'ADD',
        'IRIS-COMMERCE-WATER',
        2
    );

    if result.outcome <> 'ADDED'
       or result.item_quantity_cartons <> 2
       or result.cart_quantity_cartons <> 2
       or result.cart_total_thb <> 360.00 then
        raise exception 'natural-language add returned invalid totals: %', row_to_json(result);
    end if;

    perform public.change_line_cart_item_once(
        '01COMMERCEACTION000000000000001',
        'U88888888888888888888888888888888',
        'ADD',
        'IRIS-COMMERCE-WATER',
        2
    );

    if (
        select item.quantity_cartons
        from public.line_cart_items as item
        join public.line_carts as cart on cart.id = item.cart_id
        join public.line_accounts as account on account.id = cart.line_account_id
        where account.line_user_id = 'U88888888888888888888888888888888'
          and cart.status = 'active'
    ) <> 2 then
        raise exception 'replayed add changed the cart twice';
    end if;

    perform public.claim_line_product_question(
        '01COMMERCEACTION000000000000002',
        'U11111111111111111111111111111111',
        'U88888888888888888888888888888888',
        'commerce-action-message-2',
        'เอาออกหนึ่งลัง',
        '2026-12-11T01:00:01Z',
        false
    );

    select * into result
    from public.change_line_cart_item_once(
        '01COMMERCEACTION000000000000002',
        'U88888888888888888888888888888888',
        'REMOVE',
        'IRIS-COMMERCE-WATER',
        1
    );

    if result.outcome <> 'UPDATED'
       or result.item_quantity_cartons <> 1
       or result.cart_total_thb <> 180.00 then
        raise exception 'cart reduction returned invalid totals: %', row_to_json(result);
    end if;

    perform public.change_line_cart_item_once(
        '01COMMERCEACTION000000000000002',
        'U88888888888888888888888888888888',
        'REMOVE',
        'IRIS-COMMERCE-WATER',
        1
    );

    if (
        select item.quantity_cartons
        from public.line_cart_items as item
        join public.line_carts as cart on cart.id = item.cart_id
        join public.line_accounts as account on account.id = cart.line_account_id
        where account.line_user_id = 'U88888888888888888888888888888888'
          and cart.status = 'active'
    ) <> 1 then
        raise exception 'replayed removal changed the cart twice';
    end if;

    perform public.claim_line_product_question(
        '01COMMERCEACTION000000000000003',
        'U11111111111111111111111111111111',
        'U88888888888888888888888888888888',
        'commerce-action-message-3',
        'เอาออกสองลัง',
        '2026-12-11T01:00:02Z',
        false
    );

    select * into result
    from public.change_line_cart_item_once(
        '01COMMERCEACTION000000000000003',
        'U88888888888888888888888888888888',
        'REMOVE',
        'IRIS-COMMERCE-WATER',
        2
    );

    if result.outcome <> 'REMOVED'
       or result.item_quantity_cartons is not null
       or result.cart_quantity_cartons <> 0
       or result.cart_total_thb <> 0 then
        raise exception 'cart removal returned invalid totals: %', row_to_json(result);
    end if;

    perform public.claim_line_product_question(
        '01COMMERCEACTION000000000000004',
        'U11111111111111111111111111111111',
        'U88888888888888888888888888888888',
        'commerce-action-message-4',
        'จ่ายตัง',
        '2026-12-11T01:00:03Z',
        false
    );

    select * into result
    from public.checkout_line_cart_once(
        '01COMMERCEACTION000000000000004',
        'U88888888888888888888888888888888',
        true
    );

    if result.outcome <> 'EMPTY_CART' then
        raise exception 'empty cart checkout returned an invalid outcome';
    end if;

    perform public.claim_line_product_question(
        '01COMMERCEACTION000000000000005',
        'U11111111111111111111111111111111',
        'U88888888888888888888888888888888',
        'commerce-action-message-5',
        'เพิ่มน้ำสองลัง',
        '2026-12-11T01:00:04Z',
        false
    );
    perform public.change_line_cart_item_once(
        '01COMMERCEACTION000000000000005',
        'U88888888888888888888888888888888',
        'ADD',
        'IRIS-COMMERCE-WATER',
        2
    );

    perform public.claim_line_product_question(
        '01COMMERCEACTION000000000000006',
        'U11111111111111111111111111111111',
        'U88888888888888888888888888888888',
        'commerce-action-message-6',
        'คิดเงิน',
        '2026-12-11T01:00:05Z',
        false
    );

    select * into result
    from public.checkout_line_cart_once(
        '01COMMERCEACTION000000000000006',
        'U88888888888888888888888888888888',
        true
    );

    if result.outcome <> 'ADDRESS_REQUIRED' then
        raise exception 'checkout without an address did not request one';
    end if;

    perform public.save_line_shipping_address(
        '01COMMERCEACTION000000000000006',
        'U88888888888888888888888888888888',
        'สมหญิง จริงใจ',
        '0899999999',
        '88 ถนนตัวอย่าง',
        null,
        'บางนา',
        'บางนา',
        'กรุงเทพมหานคร',
        '10260'
    );

    select * into result
    from public.checkout_line_cart_once(
        '01COMMERCEACTION000000000000006',
        'U88888888888888888888888888888888',
        false
    );

    if result.outcome <> 'CONFIRMATION_REQUIRED' then
        raise exception 'checkout without explicit confirmation created an order';
    end if;

    select * into result
    from public.checkout_line_cart_once(
        '01COMMERCEACTION000000000000006',
        'U88888888888888888888888888888888',
        true
    );

    if result.outcome <> 'CREATED'
       or result.order_number is null
       or result.order_total_thb <> 360.00
       or result.payment_method <> 'cod' then
        raise exception 'confirmed checkout returned invalid order data: %', row_to_json(result);
    end if;
    first_order_id := result.order_id;

    select * into result
    from public.checkout_line_cart_once(
        '01COMMERCEACTION000000000000006',
        'U88888888888888888888888888888888',
        true
    );

    if result.outcome <> 'CREATED'
       or result.order_id <> first_order_id
       or (
            select count(*)
            from public.orders
            where line_account_id = (
                select id from public.line_accounts
                where line_user_id = 'U88888888888888888888888888888888'
            )
       ) <> 1 then
        raise exception 'replayed checkout created a duplicate order';
    end if;

    begin
        perform public.change_line_cart_item_once(
            '01COMMERCEACTION000000000000005',
            'U99999999999999999999999999999999',
            'ADD',
            'IRIS-COMMERCE-WATER',
            1
        );
        raise exception 'mismatched action ownership was accepted';
    exception
        when check_violation then null;
    end;
end
$$;

reset role;

do $$
begin
    if has_table_privilege('anon', 'public.line_commerce_mutations', 'select')
       or has_table_privilege(
            'authenticated',
            'public.line_commerce_mutations',
            'select'
       )
       or has_function_privilege(
            'anon',
            'public.change_line_cart_item_once(text,text,text,text,integer)',
            'execute'
       )
       or has_function_privilege(
            'authenticated',
            'public.checkout_line_cart_once(text,text,boolean)',
            'execute'
       ) then
        raise exception 'LINE commerce action access is too broad';
    end if;
end
$$;

rollback;
