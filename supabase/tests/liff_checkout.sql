\set ON_ERROR_STOP on

begin;

do $$
begin
    if to_regprocedure(
        'public.create_line_order_from_cart(text,uuid,text,text,text,text,text,text,text,text,text)'
    ) is null then
        raise exception 'LIFF checkout RPC is missing';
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
    ('IRIS-CHECKOUT-OK', 'น้ำแร่ Checkout', 'checkout water', '24 ขวดต่อลัง', 180.00, 3, true),
    ('IRIS-CHECKOUT-LOW', 'สินค้าสต็อกไม่พอ', 'checkout low stock', '12 ชิ้นต่อลัง', 90.00, 1, true),
    ('IRIS-CHECKOUT-OFF', 'สินค้าปิดขาย Checkout', 'checkout inactive', '6 ชิ้นต่อลัง', 75.00, 5, false);

set role service_role;

do $$
declare
    buyer_account_id uuid;
    low_account_id uuid;
    inactive_account_id uuid;
    buyer_cart_id uuid;
    low_cart_id uuid;
    inactive_cart_id uuid;
    first_result record;
    retry_result record;
    result record;
begin
    buyer_account_id := public.ensure_line_account(
        'U77777777777777777777777777777777'
    );
    low_account_id := public.ensure_line_account(
        'U88888888888888888888888888888888'
    );
    inactive_account_id := public.ensure_line_account(
        'U99999999999999999999999999999999'
    );

    insert into public.line_carts (line_account_id)
    values (buyer_account_id)
    returning id into buyer_cart_id;

    insert into public.line_carts (line_account_id)
    values (low_account_id)
    returning id into low_cart_id;

    insert into public.line_carts (line_account_id)
    values (inactive_account_id)
    returning id into inactive_cart_id;

    insert into public.line_cart_items (cart_id, product_id, quantity_cartons)
    select buyer_cart_id, product.id, 2
    from public.products as product
    where product.sku = 'IRIS-CHECKOUT-OK';

    insert into public.line_cart_items (cart_id, product_id, quantity_cartons)
    select low_cart_id, product.id, 2
    from public.products as product
    where product.sku = 'IRIS-CHECKOUT-LOW';

    insert into public.line_cart_items (cart_id, product_id, quantity_cartons)
    select inactive_cart_id, product.id, 1
    from public.products as product
    where product.sku = 'IRIS-CHECKOUT-OFF';

    select * into first_result
    from public.create_line_order_from_cart(
        'U77777777777777777777777777777777',
        '70000000-0000-4000-8000-000000000001',
        'สมชาย ใจดี',
        '0812345678',
        '99 ถนนสุขุมวิท',
        'อาคาร A ชั้น 2',
        'คลองเตย',
        'คลองเตย',
        'กรุงเทพมหานคร',
        '10110',
        'โทรก่อนจัดส่ง'
    );

    if first_result.outcome <> 'CREATED'
       or first_result.order_id is null
       or first_result.order_number is null
       or first_result.order_total_thb <> 360.00
       or first_result.order_placed_at is null then
        raise exception 'checkout returned an invalid order: %', row_to_json(first_result);
    end if;

    if not exists (
        select 1
        from public.orders as order_row
        where order_row.id = first_result.order_id
          and order_row.line_account_id = buyer_account_id
          and order_row.source_line_cart_id = buyer_cart_id
          and order_row.user_id is null
          and order_row.created_by is null
          and order_row.status = 'confirmed'
          and order_row.payment_status = 'unpaid'
          and order_row.payment_method = 'cod'
          and order_row.customer_name = 'สมชาย ใจดี'
          and order_row.customer_phone = '0812345678'
          and order_row.subtotal_thb = 360.00
          and order_row.grand_total_thb = 360.00
          and order_row.notes = 'โทรก่อนจัดส่ง'
    ) then
        raise exception 'LINE order identity, status, customer, or total is invalid';
    end if;

    if not exists (
        select 1
        from public.order_addresses
        where order_id = first_result.order_id
          and address_kind = 'shipping'
          and source_address_id is null
          and recipient_name = 'สมชาย ใจดี'
          and phone = '0812345678'
          and address_line1 = '99 ถนนสุขุมวิท'
          and address_line2 = 'อาคาร A ชั้น 2'
          and subdistrict = 'คลองเตย'
          and district = 'คลองเตย'
          and province = 'กรุงเทพมหานคร'
          and postal_code = '10110'
          and country_code = 'TH'
    ) then
        raise exception 'shipping snapshot is invalid';
    end if;

    if not exists (
        select 1
        from public.order_items
        where order_id = first_result.order_id
          and sku_snapshot = 'IRIS-CHECKOUT-OK'
          and product_name_snapshot = 'น้ำแร่ Checkout'
          and quantity_cartons = 2
          and unit_price_thb = 180.00
          and line_total_thb = 360.00
    ) then
        raise exception 'order item snapshot is invalid';
    end if;

    if (select stock_cartons from public.products
        where sku = 'IRIS-CHECKOUT-OK') <> 1
       or (select status from public.line_carts
           where id = buyer_cart_id) <> 'converted'
       or (select count(*) from public.stock_movements
           where order_id = first_result.order_id
             and movement_type = 'order_confirmed'
             and quantity_delta = -2) <> 1
       or (select count(*) from public.order_status_history
           where order_id = first_result.order_id) <> 2 then
        raise exception 'checkout side effects are incomplete';
    end if;

    select * into retry_result
    from public.create_line_order_from_cart(
        'U77777777777777777777777777777777',
        '70000000-0000-4000-8000-000000000001',
        'ข้อมูล retry ที่ต้องไม่เขียนทับ',
        '0899999999',
        '1 ถนน retry',
        null,
        'บางรัก',
        'บางรัก',
        'กรุงเทพมหานคร',
        '10500',
        null
    );

    if retry_result.outcome <> 'CREATED'
       or retry_result.order_id <> first_result.order_id
       or retry_result.order_number <> first_result.order_number
       or (select count(*) from public.orders
           where line_account_id = buyer_account_id) <> 1
       or (select stock_cartons from public.products
           where sku = 'IRIS-CHECKOUT-OK') <> 1 then
        raise exception 'idempotent retry duplicated or changed the order';
    end if;

    select * into result
    from public.create_line_order_from_cart(
        'U77777777777777777777777777777777',
        '70000000-0000-4000-8000-000000000002',
        'สมชาย ใจดี',
        '0812345678',
        '99 ถนนสุขุมวิท',
        null,
        'คลองเตย',
        'คลองเตย',
        'กรุงเทพมหานคร',
        '10110',
        null
    );

    if result.outcome <> 'EMPTY_CART'
       or (select count(*) from public.orders
           where line_account_id = buyer_account_id) <> 1 then
        raise exception 'converted cart created another order';
    end if;

    select * into result
    from public.create_line_order_from_cart(
        'U88888888888888888888888888888888',
        '80000000-0000-4000-8000-000000000001',
        'ลูกค้า Stock',
        '0823456789',
        '10 ถนนทดสอบ',
        null,
        'เมือง',
        'เมือง',
        'เชียงใหม่',
        '50000',
        null
    );

    if result.outcome <> 'INSUFFICIENT_STOCK'
       or (select status from public.line_carts where id = low_cart_id) <> 'active'
       or exists (select 1 from public.orders where line_account_id = low_account_id)
       or (select stock_cartons from public.products
           where sku = 'IRIS-CHECKOUT-LOW') <> 1 then
        raise exception 'insufficient-stock checkout changed persistent state';
    end if;

    select * into result
    from public.create_line_order_from_cart(
        'U99999999999999999999999999999999',
        '90000000-0000-4000-8000-000000000001',
        'ลูกค้า Inactive',
        '0834567890',
        '11 ถนนทดสอบ',
        null,
        'เมือง',
        'เมือง',
        'ขอนแก่น',
        '40000',
        null
    );

    if result.outcome <> 'PRODUCT_UNAVAILABLE'
       or (select status from public.line_carts
           where id = inactive_cart_id) <> 'active'
       or exists (
            select 1 from public.orders
            where line_account_id = inactive_account_id
       ) then
        raise exception 'inactive-product checkout changed persistent state';
    end if;
end
$$;

reset role;

do $$
begin
    if has_function_privilege(
        'anon',
        'public.create_line_order_from_cart(text,uuid,text,text,text,text,text,text,text,text,text)',
        'execute'
    ) or has_function_privilege(
        'authenticated',
        'public.create_line_order_from_cart(text,uuid,text,text,text,text,text,text,text,text,text)',
        'execute'
    ) then
        raise exception 'LIFF checkout RPC must be server-only';
    end if;

    if has_table_privilege('anon', 'public.line_order_requests', 'select')
       or has_table_privilege(
            'authenticated',
            'public.line_order_requests',
            'select'
       ) then
        raise exception 'LIFF order request ledger must be server-only';
    end if;
end
$$;

rollback;
