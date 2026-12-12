\set ON_ERROR_STOP on

begin;

do $$
begin
    if to_regprocedure(
        'public.get_line_shipping_address_for_liff(text)'
    ) is null
       or to_regprocedure(
        'public.save_line_shipping_address_for_liff(text,text,text,text,text,text,text,text,text)'
    ) is null then
        raise exception 'LIFF shipping address RPCs are missing';
    end if;
end
$$;

set role service_role;

do $$
declare
    address_row record;
begin
    perform public.ensure_line_account(
        'U66666666666666666666666666666666'
    );
    perform public.ensure_line_account(
        'U77777777777777777777777777777777'
    );

    select * into address_row
    from public.save_line_shipping_address_for_liff(
        'U66666666666666666666666666666666',
        'สมชาย ใจดี',
        '0812345678',
        '99 ถนนสุขุมวิท',
        null,
        'คลองเตย',
        'คลองเตย',
        'กรุงเทพมหานคร',
        '10110'
    );

    if address_row.recipient_name <> 'สมชาย ใจดี'
       or address_row.postal_code <> '10110' then
        raise exception 'LIFF address save returned an invalid row';
    end if;

    select * into address_row
    from public.get_line_shipping_address_for_liff(
        'U66666666666666666666666666666666'
    );

    if address_row.address_line1 <> '99 ถนนสุขุมวิท' then
        raise exception 'LIFF owner cannot read the saved address';
    end if;

    if exists (
        select 1
        from public.get_line_shipping_address_for_liff(
            'U77777777777777777777777777777777'
        )
    ) then
        raise exception 'another LINE owner can read the saved address';
    end if;

    begin
        perform public.get_line_shipping_address_for_liff('attacker');
        raise exception 'invalid LINE identity was accepted';
    exception
        when invalid_parameter_value then null;
    end;
end
$$;

reset role;

do $$
begin
    if has_function_privilege(
        'anon',
        'public.get_line_shipping_address_for_liff(text)',
        'execute'
    )
       or has_function_privilege(
        'authenticated',
        'public.get_line_shipping_address_for_liff(text)',
        'execute'
    )
       or has_function_privilege(
        'anon',
        'public.save_line_shipping_address_for_liff(text,text,text,text,text,text,text,text,text)',
        'execute'
    )
       or has_function_privilege(
        'authenticated',
        'public.save_line_shipping_address_for_liff(text,text,text,text,text,text,text,text,text)',
        'execute'
    ) then
        raise exception 'LIFF shipping address RPC access is too broad';
    end if;
end
$$;

rollback;
