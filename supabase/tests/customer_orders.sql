\set ON_ERROR_STOP on

begin;

do $$
begin
    if to_regclass('public.user_profiles') is null
       or to_regclass('public.user_addresses') is null then
        raise exception 'customer profile schema is incomplete';
    end if;
end
$$;

insert into auth.users (id, email, phone, raw_user_meta_data)
values
    ('10000000-0000-0000-0000-000000000001', 'alice@example.com', '0800000001', '{"full_name":"Alice"}'),
    ('10000000-0000-0000-0000-000000000002', 'bob@example.com', '0800000002', '{"full_name":"Bob"}'),
    ('10000000-0000-0000-0000-000000000003', 'staff@example.com', '0800000003', '{"full_name":"Staff"}');

insert into public.staff_members (user_id, role)
values ('10000000-0000-0000-0000-000000000003', 'sales');

insert into public.products
    (sku, name, search_keywords, price_per_carton, stock_cartons, is_active)
values
    ('ORDER-TEA', 'ชาสำหรับทดสอบออเดอร์', 'order tea', 120.00, 10, true),
    ('ORDER-OLD', 'สินค้าปิดใช้งาน', 'inactive', 50.00, 10, false);

do $$
begin
    if (select count(*) from public.user_profiles
        where user_id in (
            '10000000-0000-0000-0000-000000000001',
            '10000000-0000-0000-0000-000000000002',
            '10000000-0000-0000-0000-000000000003'
        )) <> 3 then
        raise exception 'auth user profile synchronization failed';
    end if;
end
$$;

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', false);
set role authenticated;

insert into public.user_addresses (
    user_id,
    label,
    recipient_name,
    phone,
    address_line1,
    subdistrict,
    district,
    province,
    postal_code,
    is_default_shipping,
    is_default_billing
)
values (
    '10000000-0000-0000-0000-000000000001',
    'บ้าน',
    'Alice',
    '0800000001',
    '99 ถนนสุขุมวิท',
    'คลองเตย',
    'คลองเตย',
    'กรุงเทพมหานคร',
    '10110',
    true,
    true
);

do $$
begin
    if (select count(*) from public.user_addresses) <> 1 then
        raise exception 'customer cannot read own address';
    end if;

    begin
        insert into public.user_addresses (
            user_id,
            label,
            recipient_name,
            phone,
            address_line1,
            subdistrict,
            district,
            province,
            postal_code,
            is_default_shipping
        )
        values (
            '10000000-0000-0000-0000-000000000001',
            'ที่อยู่ซ้ำ',
            'Alice',
            '0800000001',
            '1 ถนนทดสอบ',
            'คลองเตย',
            'คลองเตย',
            'กรุงเทพมหานคร',
            '10110',
            true
        );
        raise exception 'duplicate default shipping address unexpectedly succeeded';
    exception
        when unique_violation then null;
    end;
end
$$;

reset role;

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', false);
set role authenticated;
do $$
begin
    if exists (select 1 from public.user_addresses) then
        raise exception 'customer can read another customer address';
    end if;
end
$$;
reset role;

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', false);
set role authenticated;
do $$
begin
    if exists (select 1 from public.user_addresses) then
        raise exception 'staff can read private customer address book';
    end if;
end
$$;
reset role;

do $$
begin
    if to_regclass('public.orders') is null
       or to_regclass('public.order_addresses') is null
       or to_regclass('public.order_items') is null
       or to_regclass('public.order_status_history') is null
       or to_regclass('public.stock_movements') is null then
        raise exception 'customer order schema is incomplete';
    end if;
end
$$;

set role service_role;

insert into public.orders (
    user_id,
    created_by,
    customer_name,
    customer_email,
    customer_phone,
    notes
)
values (
    '10000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    'Client spoofed customer',
    'attacker@example.com',
    '0899999999',
    'integration test'
);

insert into public.order_addresses (order_id, address_kind, source_address_id)
select order_row.id, 'shipping', address_row.id
from public.orders as order_row
cross join public.user_addresses as address_row
where order_row.user_id = '10000000-0000-0000-0000-000000000001'
  and address_row.user_id = order_row.user_id;

insert into public.order_items (
    order_id,
    product_id,
    sku_snapshot,
    product_name_snapshot,
    quantity_cartons,
    unit_price_thb
)
select
    order_row.id,
    product_row.id,
    'CLIENT-SPOOFED-SKU',
    'Client spoofed name',
    3,
    1.00
from public.orders as order_row
cross join public.products as product_row
where order_row.user_id = '10000000-0000-0000-0000-000000000001'
  and product_row.sku = 'ORDER-TEA';

do $$
begin
    if not exists (
        select 1
        from public.order_items
        where sku_snapshot = 'ORDER-TEA'
          and product_name_snapshot = 'ชาสำหรับทดสอบออเดอร์'
          and unit_price_thb = 120.00
          and line_total_thb = 360.00
    ) then
        raise exception 'database did not replace client product snapshots';
    end if;

    if not exists (
        select 1 from public.orders
        where subtotal_thb = 360.00
          and grand_total_thb = 360.00
          and customer_name = 'Alice'
          and customer_email = 'alice@example.com'
          and customer_phone = '0800000001'
          and order_number like (
              'ORD-'
              || to_char(timezone('Asia/Bangkok', now()), 'YYYYMMDD')
              || '-%'
          )
    ) then
        raise exception 'order totals, customer snapshot, or order number is invalid';
    end if;
end
$$;

reset role;

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', false);
set role authenticated;
do $$
begin
    if (select count(*) from public.orders) <> 1
       or (select count(*) from public.order_items) <> 1
       or (select count(*) from public.order_addresses) <> 1 then
        raise exception 'customer cannot read own order graph';
    end if;
end
$$;
reset role;

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', false);
set role authenticated;
do $$
begin
    if exists (select 1 from public.orders)
       or exists (select 1 from public.order_items)
       or exists (select 1 from public.order_addresses) then
        raise exception 'customer can read another customer order';
    end if;
end
$$;
reset role;

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', false);
set role authenticated;
do $$
begin
    if (select count(*) from public.orders) <> 1 then
        raise exception 'staff cannot read customer order';
    end if;
end
$$;
reset role;

set role service_role;
update public.orders
set status = 'confirmed',
    updated_by = '10000000-0000-0000-0000-000000000003'
where user_id = '10000000-0000-0000-0000-000000000001';

do $$
begin
    if (select stock_cartons from public.products where sku = 'ORDER-TEA') <> 7 then
        raise exception 'order confirmation did not deduct stock';
    end if;

    if (select count(*) from public.stock_movements
        where movement_type = 'order_confirmed' and quantity_delta = -3) <> 1 then
        raise exception 'confirmation stock movement is missing';
    end if;

    begin
        update public.order_items set quantity_cartons = 4;
        raise exception 'confirmed order item mutation unexpectedly succeeded';
    exception
        when check_violation then null;
    end;
end
$$;

update public.orders
set status = 'cancelled',
    updated_by = '10000000-0000-0000-0000-000000000003',
    cancellation_reason = 'integration test'
where user_id = '10000000-0000-0000-0000-000000000001';

do $$
begin
    if (select stock_cartons from public.products where sku = 'ORDER-TEA') <> 10 then
        raise exception 'order cancellation did not restore stock';
    end if;

    if (select count(*) from public.stock_movements
        where movement_type = 'order_cancelled' and quantity_delta = 3) <> 1 then
        raise exception 'cancellation stock movement is missing';
    end if;

    if (select count(*) from public.order_status_history) <> 3 then
        raise exception 'status history should contain created, confirmed, cancelled';
    end if;

    begin
        update public.orders set status = 'confirmed';
        raise exception 'invalid cancelled-to-confirmed transition unexpectedly succeeded';
    exception
        when check_violation then null;
    end;
end
$$;

insert into public.orders (
    user_id,
    created_by,
    customer_name,
    customer_email,
    customer_phone,
    notes
)
values (
    '10000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    'Alice',
    'alice@example.com',
    '0800000001',
    'insufficient stock test'
);

insert into public.order_addresses (order_id, address_kind, source_address_id)
select order_row.id, 'shipping', address_row.id
from public.orders as order_row
cross join public.user_addresses as address_row
where order_row.notes = 'insufficient stock test'
  and address_row.user_id = order_row.user_id;

insert into public.order_items (
    order_id,
    product_id,
    sku_snapshot,
    product_name_snapshot,
    quantity_cartons,
    unit_price_thb
)
select
    order_row.id,
    product_row.id,
    'ignored',
    'ignored',
    11,
    1.00
from public.orders as order_row
cross join public.products as product_row
where order_row.notes = 'insufficient stock test'
  and product_row.sku = 'ORDER-TEA';

do $$
begin
    begin
        update public.orders
        set status = 'confirmed',
            updated_by = '10000000-0000-0000-0000-000000000003'
        where notes = 'insufficient stock test';
        raise exception 'insufficient-stock confirmation unexpectedly succeeded';
    exception
        when check_violation then null;
    end;

    if (select stock_cartons from public.products where sku = 'ORDER-TEA') <> 10 then
        raise exception 'failed confirmation changed stock';
    end if;

    if not exists (
        select 1 from public.orders
        where notes = 'insufficient stock test' and status = 'pending'
    ) then
        raise exception 'failed confirmation changed order status';
    end if;

    if exists (
        select 1
        from public.stock_movements as movement
        join public.orders as order_row on order_row.id = movement.order_id
        where order_row.notes = 'insufficient stock test'
    ) then
        raise exception 'failed confirmation created a stock movement';
    end if;

    begin
        delete from public.orders where notes = 'integration test';
        raise exception 'cancelled order deletion unexpectedly succeeded';
    exception
        when check_violation then null;
    end;

    delete from public.orders where notes = 'insufficient stock test';
    if found then
        if exists (
            select 1 from public.orders
            where notes = 'insufficient stock test'
        ) then
            raise exception 'pending order deletion left the order behind';
        end if;
    else
        raise exception 'pending order deletion did not find its order';
    end if;
end
$$;

reset role;

delete from auth.users
where id = '10000000-0000-0000-0000-000000000001';

do $$
begin
    if exists (
        select 1 from public.user_profiles
        where user_id = '10000000-0000-0000-0000-000000000001'
    ) then
        raise exception 'deleted auth user profile was not removed';
    end if;

    if (select count(*) from public.orders) <> 1
       or exists (select 1 from public.orders where user_id is not null)
       or not exists (
            select 1 from public.orders
            where customer_name = 'Alice'
              and customer_email = 'alice@example.com'
       ) then
        raise exception 'auth user deletion did not preserve order snapshots';
    end if;

    if (select count(*) from public.order_addresses) <> 1
       or exists (
            select 1 from public.order_addresses
            where source_address_id is not null
       ) then
        raise exception 'auth user deletion did not preserve address snapshots';
    end if;

    if (select count(*) from public.order_status_history) <> 3
       or (select count(*) from public.stock_movements) <> 2 then
        raise exception 'auth user deletion did not preserve order audit data';
    end if;
end
$$;

rollback;
