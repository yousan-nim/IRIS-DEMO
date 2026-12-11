\set ON_ERROR_STOP on

begin;

do $$
begin
    if to_regclass('public.line_shipping_addresses') is null
       or to_regclass('public.line_conversation_states') is null
       or to_regprocedure(
            'public.get_line_shipping_address(text,text)'
          ) is null
       or to_regprocedure(
            'public.save_line_shipping_address(text,text,text,text,text,text,text,text,text,text)'
          ) is null
       or to_regprocedure(
            'public.get_line_conversation_context(text,text)'
          ) is null
       or to_regprocedure(
            'public.save_line_conversation_context(text,text,text[],text,text)'
          ) is null then
        raise exception 'LINE commerce context schema is incomplete';
    end if;
end
$$;

set role service_role;

do $$
declare
    address_row record;
    context_row record;
begin
    perform public.claim_line_product_question(
        '01COMMERCECONTEXT00000000000001',
        'U11111111111111111111111111111111',
        'U66666666666666666666666666666666',
        'commerce-context-message-1',
        'มีน้ำแร่ไหม',
        '2026-12-11T00:00:00Z',
        false
    );
    perform public.claim_line_product_question(
        '01COMMERCECONTEXT00000000000002',
        'U11111111111111111111111111111111',
        'U77777777777777777777777777777777',
        'commerce-context-message-2',
        'มีชาไหม',
        '2026-12-11T00:00:01Z',
        false
    );

    select * into address_row
    from public.save_line_shipping_address(
        '01COMMERCECONTEXT00000000000001',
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

    if address_row.outcome <> 'SAVED'
       or address_row.recipient_name <> 'สมชาย ใจดี'
       or address_row.postal_code <> '10110' then
        raise exception 'address save returned an invalid row: %', row_to_json(address_row);
    end if;

    select * into address_row
    from public.get_line_shipping_address(
        '01COMMERCECONTEXT00000000000001',
        'U66666666666666666666666666666666'
    );

    if address_row.outcome <> 'FOUND'
       or address_row.address_line1 <> '99 ถนนสุขุมวิท' then
        raise exception 'saved address cannot be read by its owner';
    end if;

    if exists (
        select 1
        from public.get_line_shipping_address(
            '01COMMERCECONTEXT00000000000002',
            'U77777777777777777777777777777777'
        )
        where outcome = 'FOUND'
    ) then
        raise exception 'another LINE account can read the saved address';
    end if;

    begin
        perform public.get_line_shipping_address(
            '01COMMERCECONTEXT00000000000001',
            'U77777777777777777777777777777777'
        );
        raise exception 'mismatched webhook ownership was accepted';
    exception
        when check_violation then null;
    end;

    select * into context_row
    from public.save_line_conversation_context(
        '01COMMERCECONTEXT00000000000001',
        'U66666666666666666666666666666666',
        array['IRIS-WATER-001'],
        'PRODUCT_SEARCH',
        null
    );

    if context_row.last_product_skus <> array['IRIS-WATER-001']
       or context_row.last_intent <> 'PRODUCT_SEARCH'
       or context_row.expires_at <= now() then
        raise exception 'conversation context save returned invalid data';
    end if;

    select * into context_row
    from public.get_line_conversation_context(
        '01COMMERCECONTEXT00000000000001',
        'U66666666666666666666666666666666'
    );

    if context_row.last_product_skus <> array['IRIS-WATER-001'] then
        raise exception 'conversation context cannot be read by its owner';
    end if;

    update public.line_conversation_states
    set expires_at = now() - interval '1 second'
    where line_account_id = (
        select id from public.line_accounts
        where line_user_id = 'U66666666666666666666666666666666'
    );

    if exists (
        select 1
        from public.get_line_conversation_context(
            '01COMMERCECONTEXT00000000000001',
            'U66666666666666666666666666666666'
        )
    ) then
        raise exception 'expired conversation context was returned';
    end if;
end
$$;

reset role;

do $$
begin
    if has_table_privilege('anon', 'public.line_shipping_addresses', 'select')
       or has_table_privilege(
            'authenticated',
            'public.line_shipping_addresses',
            'select'
       )
       or has_table_privilege('anon', 'public.line_conversation_states', 'select')
       or has_table_privilege(
            'authenticated',
            'public.line_conversation_states',
            'select'
       )
       or has_function_privilege(
            'anon',
            'public.get_line_shipping_address(text,text)',
            'execute'
       )
       or has_function_privilege(
            'authenticated',
            'public.save_line_conversation_context(text,text,text[],text,text)',
            'execute'
       ) then
        raise exception 'LINE commerce context access is too broad';
    end if;
end
$$;

rollback;
