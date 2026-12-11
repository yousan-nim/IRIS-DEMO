begin;

create table public.line_shipping_addresses (
    line_account_id uuid primary key
        references public.line_accounts (id) on delete cascade,
    recipient_name text not null
        check (
            recipient_name = btrim(recipient_name)
            and char_length(recipient_name) between 1 and 120
        ),
    phone text not null
        check (
            phone = btrim(phone)
            and char_length(phone) between 8 and 32
            and phone ~ '^[0-9+() -]+$'
        ),
    address_line1 text not null
        check (
            address_line1 = btrim(address_line1)
            and char_length(address_line1) between 1 and 250
        ),
    address_line2 text
        check (
            address_line2 is null
            or (
                address_line2 = btrim(address_line2)
                and char_length(address_line2) between 1 and 250
            )
        ),
    subdistrict text not null
        check (
            subdistrict = btrim(subdistrict)
            and char_length(subdistrict) between 1 and 120
        ),
    district text not null
        check (
            district = btrim(district)
            and char_length(district) between 1 and 120
        ),
    province text not null
        check (
            province = btrim(province)
            and char_length(province) between 1 and 120
        ),
    postal_code text not null check (postal_code ~ '^[0-9]{5}$'),
    country_code text not null default 'TH' check (country_code = 'TH'),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.line_conversation_states (
    line_account_id uuid primary key
        references public.line_accounts (id) on delete cascade,
    last_product_skus text[] not null default '{}'
        check (
            cardinality(last_product_skus) between 0 and 5
            and array_position(last_product_skus, null) is null
        ),
    last_intent text not null default 'NONE'
        check (
            last_intent in (
                'NONE',
                'PRODUCT_SEARCH',
                'PRODUCT_INFO',
                'CART_UPDATE',
                'CART_VIEW',
                'ADDRESS',
                'CHECKOUT'
            )
        ),
    pending_action text
        check (
            pending_action is null
            or pending_action in (
                'AWAITING_PRODUCT',
                'AWAITING_ADDRESS',
                'AWAITING_CHECKOUT_CONFIRMATION'
            )
        ),
    expires_at timestamptz not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index line_conversation_states_expires_idx
    on public.line_conversation_states (expires_at);

create trigger line_shipping_addresses_set_updated_at
before update on public.line_shipping_addresses
for each row execute function private.set_updated_at();

create trigger line_conversation_states_set_updated_at
before update on public.line_conversation_states
for each row execute function private.set_updated_at();

alter table public.line_shipping_addresses enable row level security;
alter table public.line_conversation_states enable row level security;

revoke all on public.line_shipping_addresses, public.line_conversation_states
    from public, anon, authenticated;
grant all on public.line_shipping_addresses, public.line_conversation_states
    to service_role;

create function private.line_account_for_webhook(
    p_webhook_event_id text,
    p_line_user_id text
)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    account_id uuid;
begin
    if p_webhook_event_id is null
       or char_length(p_webhook_event_id) not between 1 and 64
       or p_line_user_id is null
       or p_line_user_id !~ '^U[0-9a-f]{32}$' then
        raise exception using
            errcode = '22023',
            message = 'invalid LINE webhook identity';
    end if;

    select event.line_account_id
    into account_id
    from public.line_product_question_events as event
    join public.line_accounts as account on account.id = event.line_account_id
    where event.webhook_event_id = p_webhook_event_id
      and account.line_user_id = p_line_user_id;

    if not found then
        raise exception using
            errcode = '23514',
            message = 'webhook event does not belong to the LINE account';
    end if;

    return account_id;
end
$$;

revoke all on function private.line_account_for_webhook(text, text)
    from public, anon, authenticated, service_role;

create function public.get_line_shipping_address(
    p_webhook_event_id text,
    p_line_user_id text
)
returns table (
    outcome text,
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
declare
    account_id uuid;
begin
    account_id := private.line_account_for_webhook(
        p_webhook_event_id,
        p_line_user_id
    );

    return query
    select
        'FOUND'::text,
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

    if not found then
        return query select
            'ADDRESS_REQUIRED'::text,
            null::text,
            null::text,
            null::text,
            null::text,
            null::text,
            null::text,
            null::text,
            null::text;
    end if;
end
$$;

create function public.save_line_shipping_address(
    p_webhook_event_id text,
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
    outcome text,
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
    if char_length(clean_recipient_name) not between 1 and 120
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
            message = 'invalid LINE shipping address';
    end if;

    account_id := private.line_account_for_webhook(
        p_webhook_event_id,
        p_line_user_id
    );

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
        postal_code = excluded.postal_code
    returning
        'SAVED'::text,
        address.recipient_name,
        address.phone,
        address.address_line1,
        address.address_line2,
        address.subdistrict,
        address.district,
        address.province,
        address.postal_code
    into
        outcome,
        recipient_name,
        phone,
        address_line1,
        address_line2,
        subdistrict,
        district,
        province,
        postal_code;

    return next;
end
$$;

create function public.get_line_conversation_context(
    p_webhook_event_id text,
    p_line_user_id text
)
returns table (
    last_product_skus text[],
    last_intent text,
    pending_action text,
    expires_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    account_id uuid;
begin
    account_id := private.line_account_for_webhook(
        p_webhook_event_id,
        p_line_user_id
    );

    return query
    select
        state.last_product_skus,
        state.last_intent,
        state.pending_action,
        state.expires_at
    from public.line_conversation_states as state
    where state.line_account_id = account_id
      and state.expires_at > now();
end
$$;

create function public.save_line_conversation_context(
    p_webhook_event_id text,
    p_line_user_id text,
    p_last_product_skus text[],
    p_last_intent text,
    p_pending_action text
)
returns table (
    last_product_skus text[],
    last_intent text,
    pending_action text,
    expires_at timestamptz
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    account_id uuid;
    clean_skus text[] := coalesce(p_last_product_skus, '{}');
    clean_intent text := upper(btrim(coalesce(p_last_intent, '')));
    clean_pending text := nullif(upper(btrim(coalesce(p_pending_action, ''))), '');
begin
    if cardinality(clean_skus) not between 0 and 5
       or array_position(clean_skus, null) is not null
       or exists (
            select 1
            from unnest(clean_skus) as sku(value)
            where char_length(sku.value) > 64
               or sku.value !~ '^IRIS-[A-Z0-9]+(-[A-Z0-9]+)*$'
       )
       or (
            select count(*) from unnest(clean_skus)
       ) <> (
            select count(distinct value) from unnest(clean_skus) as sku(value)
       )
       or clean_intent not in (
            'NONE',
            'PRODUCT_SEARCH',
            'PRODUCT_INFO',
            'CART_UPDATE',
            'CART_VIEW',
            'ADDRESS',
            'CHECKOUT'
       )
       or (
            clean_pending is not null
            and clean_pending not in (
                'AWAITING_PRODUCT',
                'AWAITING_ADDRESS',
                'AWAITING_CHECKOUT_CONFIRMATION'
            )
       ) then
        raise exception using
            errcode = '22023',
            message = 'invalid LINE conversation context';
    end if;

    account_id := private.line_account_for_webhook(
        p_webhook_event_id,
        p_line_user_id
    );

    insert into public.line_conversation_states as state (
        line_account_id,
        last_product_skus,
        last_intent,
        pending_action,
        expires_at
    )
    values (
        account_id,
        clean_skus,
        clean_intent,
        clean_pending,
        now() + interval '30 minutes'
    )
    on conflict (line_account_id) do update
    set last_product_skus = excluded.last_product_skus,
        last_intent = excluded.last_intent,
        pending_action = excluded.pending_action,
        expires_at = excluded.expires_at
    returning
        state.last_product_skus,
        state.last_intent,
        state.pending_action,
        state.expires_at
    into
        last_product_skus,
        last_intent,
        pending_action,
        expires_at;

    return next;
end
$$;

revoke all on function public.get_line_shipping_address(text, text)
    from public, anon, authenticated;
revoke all on function public.save_line_shipping_address(
    text, text, text, text, text, text, text, text, text, text
) from public, anon, authenticated;
revoke all on function public.get_line_conversation_context(text, text)
    from public, anon, authenticated;
revoke all on function public.save_line_conversation_context(
    text, text, text[], text, text
) from public, anon, authenticated;

grant execute on function public.get_line_shipping_address(text, text)
    to service_role;
grant execute on function public.save_line_shipping_address(
    text, text, text, text, text, text, text, text, text, text
) to service_role;
grant execute on function public.get_line_conversation_context(text, text)
    to service_role;
grant execute on function public.save_line_conversation_context(
    text, text, text[], text, text
) to service_role;

commit;
