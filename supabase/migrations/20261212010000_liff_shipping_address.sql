begin;

create function public.get_line_shipping_address_for_liff(
    p_line_user_id text
)
returns table (
    recipient_name text,
    phone text,
    address_line1 text,
    address_line2 text,
    subdistrict text,
    district text,
    province text,
    postal_code text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if p_line_user_id is null
       or p_line_user_id !~ '^U[0-9a-f]{32}$' then
        raise exception using
            errcode = '22023',
            message = 'invalid LINE user ID';
    end if;

    return query
    select
        address.recipient_name,
        address.phone,
        address.address_line1,
        address.address_line2,
        address.subdistrict,
        address.district,
        address.province,
        address.postal_code
    from public.line_accounts as account
    join public.line_shipping_addresses as address
        on address.line_account_id = account.id
    where account.line_user_id = p_line_user_id;
end
$$;

create function public.save_line_shipping_address_for_liff(
    p_line_user_id text,
    p_recipient_name text,
    p_phone text,
    p_address_line1 text,
    p_address_line2 text,
    p_subdistrict text,
    p_district text,
    p_province text,
    p_postal_code text
)
returns table (
    recipient_name text,
    phone text,
    address_line1 text,
    address_line2 text,
    subdistrict text,
    district text,
    province text,
    postal_code text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    account_id uuid;
    clean_recipient_name text := btrim(coalesce(p_recipient_name, ''));
    clean_phone text := btrim(coalesce(p_phone, ''));
    clean_address_line1 text := btrim(coalesce(p_address_line1, ''));
    clean_address_line2 text := nullif(btrim(coalesce(p_address_line2, '')), '');
    clean_subdistrict text := btrim(coalesce(p_subdistrict, ''));
    clean_district text := btrim(coalesce(p_district, ''));
    clean_province text := btrim(coalesce(p_province, ''));
    clean_postal_code text := btrim(coalesce(p_postal_code, ''));
begin
    if p_line_user_id is null
       or p_line_user_id !~ '^U[0-9a-f]{32}$'
       or char_length(clean_recipient_name) not between 1 and 120
       or char_length(clean_phone) not between 8 and 32
       or clean_phone !~ '^[0-9+() -]+$'
       or char_length(clean_address_line1) not between 1 and 250
       or (
            clean_address_line2 is not null
            and char_length(clean_address_line2) > 250
       )
       or char_length(clean_subdistrict) not between 1 and 120
       or char_length(clean_district) not between 1 and 120
       or char_length(clean_province) not between 1 and 120
       or clean_postal_code !~ '^[0-9]{5}$' then
        raise exception using
            errcode = '22023',
            message = 'invalid LIFF shipping address';
    end if;

    select account.id
    into account_id
    from public.line_accounts as account
    where account.line_user_id = p_line_user_id;

    if not found then
        raise exception using
            errcode = '23514',
            message = 'LINE account is missing';
    end if;

    insert into public.line_shipping_addresses as address (
        line_account_id,
        recipient_name,
        phone,
        address_line1,
        address_line2,
        subdistrict,
        district,
        province,
        postal_code
    )
    values (
        account_id,
        clean_recipient_name,
        clean_phone,
        clean_address_line1,
        clean_address_line2,
        clean_subdistrict,
        clean_district,
        clean_province,
        clean_postal_code
    )
    on conflict (line_account_id) do update
    set recipient_name = excluded.recipient_name,
        phone = excluded.phone,
        address_line1 = excluded.address_line1,
        address_line2 = excluded.address_line2,
        subdistrict = excluded.subdistrict,
        district = excluded.district,
        province = excluded.province,
        postal_code = excluded.postal_code;

    return query
    select
        address.recipient_name,
        address.phone,
        address.address_line1,
        address.address_line2,
        address.subdistrict,
        address.district,
        address.province,
        address.postal_code
    from public.line_shipping_addresses as address
    where address.line_account_id = account_id;
end
$$;

revoke all on function public.get_line_shipping_address_for_liff(text)
    from public, anon, authenticated;
revoke all on function public.save_line_shipping_address_for_liff(
    text, text, text, text, text, text, text, text, text
) from public, anon, authenticated;

grant execute on function public.get_line_shipping_address_for_liff(text)
    to service_role;
grant execute on function public.save_line_shipping_address_for_liff(
    text, text, text, text, text, text, text, text, text
) to service_role;

commit;
