\set ON_ERROR_STOP on

begin;

insert into public.products (
    sku,
    name,
    search_keywords,
    price_per_carton,
    stock_cartons,
    is_active
)
values (
    'IRIS-QUOTATION-WATER',
    'น้ำแร่ทดสอบใบเสนอราคา',
    'quotation water',
    180.00,
    10,
    true
);

set role service_role;

do $$
declare
    order_result record;
    quotation jsonb;
begin
    perform public.claim_line_product_question(
        '01QUOTATIONTEST0000000000000001',
        'U11111111111111111111111111111111',
        'U77777777777777777777777777777777',
        'quotation-message-1',
        'ยืนยันชำระเงิน',
        '2026-12-11T12:00:00Z',
        false
    );

    perform public.change_line_cart_item_once(
        '01QUOTATIONTEST0000000000000001',
        'U77777777777777777777777777777777',
        'ADD',
        'IRIS-QUOTATION-WATER',
        2
    );

    perform public.save_line_shipping_address(
        '01QUOTATIONTEST0000000000000001',
        'U77777777777777777777777777777777',
        'พงษ์ชนก น่วมเทียม',
        '0658096757',
        '302/8',
        null,
        'ในคลองบางปลากด',
        'พระสมุทรเจดีย์',
        'สมุทรปราการ',
        '10290'
    );

    select * into order_result
    from public.checkout_line_cart_once(
        '01QUOTATIONTEST0000000000000001',
        'U77777777777777777777777777777777',
        true
    );

    if order_result.outcome <> 'CREATED' then
        raise exception 'quotation fixture order was not created';
    end if;

    quotation := public.get_line_order_quotation(
        order_result.order_id,
        'U77777777777777777777777777777777'
    );

    if quotation is null
       or quotation->>'orderNumber' <> order_result.order_number
       or (quotation->>'grandTotalThb')::numeric <> 360.00
       or quotation->'address'->>'recipientName' <> 'พงษ์ชนก น่วมเทียม'
       or jsonb_array_length(quotation->'items') <> 1
       or quotation->'items'->0->>'sku' <> 'IRIS-QUOTATION-WATER'
       or (quotation->'items'->0->>'quantityCartons')::integer <> 2 then
        raise exception 'quotation snapshot is invalid: %', quotation;
    end if;

    if public.get_line_order_quotation(
        order_result.order_id,
        'U88888888888888888888888888888888'
    ) is not null then
        raise exception 'quotation was exposed to another LINE account';
    end if;
end
$$;

reset role;

do $$
begin
    if has_function_privilege(
        'anon',
        'public.get_line_order_quotation(uuid,text)',
        'execute'
    ) or has_function_privilege(
        'authenticated',
        'public.get_line_order_quotation(uuid,text)',
        'execute'
    ) or not has_function_privilege(
        'service_role',
        'public.get_line_order_quotation(uuid,text)',
        'execute'
    ) then
        raise exception 'quotation function grants are invalid';
    end if;
end
$$;

rollback;
