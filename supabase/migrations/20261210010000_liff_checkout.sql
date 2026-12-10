begin;

alter table public.orders
    add column line_account_id uuid
        references public.line_accounts (id) on delete set null,
    add column source_line_cart_id uuid
        references public.line_carts (id) on delete set null;

create index orders_line_account_created_idx
    on public.orders (line_account_id, created_at desc)
    where line_account_id is not null;
create unique index orders_source_line_cart_uidx
    on public.orders (source_line_cart_id)
    where source_line_cart_id is not null;

create table public.line_order_requests (
    request_id uuid primary key,
    line_account_id uuid not null
        references public.line_accounts (id) on delete restrict,
    order_id uuid not null unique
        references public.orders (id) on delete cascade,
    created_at timestamptz not null default now()
);

create index line_order_requests_account_created_idx
    on public.line_order_requests (line_account_id, created_at desc);

alter table public.line_order_requests enable row level security;
revoke all on public.line_order_requests from public, anon, authenticated;
grant all on public.line_order_requests to service_role;

create or replace function private.prepare_order_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    profile_row public.user_profiles%rowtype;
begin
    if new.status <> 'pending' then
        raise exception using
            errcode = '23514',
            message = 'new orders must start in pending status';
    end if;

    if new.line_account_id is null then
        if new.user_id is null or new.created_by is null then
            raise exception using
                errcode = '23514',
                message = 'user_id and created_by are required when creating an order';
        end if;

        if new.source_line_cart_id is not null then
            raise exception using
                errcode = '23514',
                message = 'non-LINE orders cannot reference a LINE cart';
        end if;

        select *
        into profile_row
        from public.user_profiles
        where user_id = new.user_id and is_active;

        if not found then
            raise exception using
                errcode = '23514',
                message = 'order customer profile is missing or inactive';
        end if;

        if new.created_by <> new.user_id
           and not exists (
                select 1 from public.staff_members
                where user_id = new.created_by
           ) then
            raise exception using
                errcode = '23514',
                message = 'created_by must be the customer or a staff member';
        end if;

        new.customer_name := profile_row.full_name;
        new.customer_email := profile_row.email;
        new.customer_phone := profile_row.phone;
        return new;
    end if;

    if new.user_id is not null
       or new.created_by is not null
       or new.source_line_cart_id is null then
        raise exception using
            errcode = '23514',
            message = 'LINE order identity is invalid';
    end if;

    if not exists (
        select 1
        from public.line_carts as cart
        where cart.id = new.source_line_cart_id
          and cart.line_account_id = new.line_account_id
    ) then
        raise exception using
            errcode = '23514',
            message = 'LINE cart does not belong to the order customer';
    end if;

    if new.payment_method is distinct from 'cod'
       or new.payment_status is distinct from 'unpaid'
       or nullif(btrim(new.customer_name), '') is null
       or nullif(btrim(new.customer_phone), '') is null then
        raise exception using
            errcode = '23514',
            message = 'LINE order customer or payment data is invalid';
    end if;

    new.customer_email := null;
    return new;
end
$$;

create function private.guard_line_order_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.line_account_id is distinct from old.line_account_id
       and not (
            old.line_account_id is not null
            and new.line_account_id is null
       ) then
        raise exception using
            errcode = '23514',
            message = 'LINE order identity cannot change';
    end if;

    if new.source_line_cart_id is distinct from old.source_line_cart_id
       and not (
            old.source_line_cart_id is not null
            and new.source_line_cart_id is null
       ) then
        raise exception using
            errcode = '23514',
            message = 'LINE order source cart cannot change';
    end if;

    return new;
end
$$;

revoke all on function private.guard_line_order_identity()
    from public, anon, authenticated;

create trigger orders_guard_line_identity
before update on public.orders
for each row execute function private.guard_line_order_identity();

create or replace function private.can_read_order(target_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.orders as order_row
        where order_row.id = target_order_id
          and (
              order_row.user_id = (select auth.uid())
              or exists (
                  select 1
                  from public.line_accounts as account
                  where account.id = order_row.line_account_id
                    and account.user_id = (select auth.uid())
              )
              or (select private.is_staff())
          )
    )
$$;

drop policy users_or_staff_read_orders on public.orders;
create policy users_or_staff_read_orders on public.orders
    for select to authenticated
    using ((select private.can_read_order(id)));

create function public.create_line_order_from_cart(
    p_line_user_id text,
    p_request_id uuid,
    p_recipient_name text,
    p_phone text,
    p_address_line1 text,
    p_address_line2 text,
    p_subdistrict text,
    p_district text,
    p_province text,
    p_postal_code text,
    p_notes text
)
returns table (
    outcome text,
    order_id uuid,
    order_number text,
    order_total_thb numeric,
    order_placed_at timestamptz
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    account_id uuid;
    active_cart_id uuid;
    created_order_id uuid;
    created_order_number text;
    created_order_total numeric;
    created_order_placed_at timestamptz;
    clean_recipient_name text := btrim(coalesce(p_recipient_name, ''));
    clean_phone text := btrim(coalesce(p_phone, ''));
    clean_address_line1 text := btrim(coalesce(p_address_line1, ''));
    clean_address_line2 text := nullif(btrim(coalesce(p_address_line2, '')), '');
    clean_subdistrict text := btrim(coalesce(p_subdistrict, ''));
    clean_district text := btrim(coalesce(p_district, ''));
    clean_province text := btrim(coalesce(p_province, ''));
    clean_postal_code text := btrim(coalesce(p_postal_code, ''));
    clean_notes text := nullif(btrim(coalesce(p_notes, '')), '');
    saved_request record;
begin
    if p_line_user_id is null
       or p_line_user_id !~ '^U[0-9a-f]{32}$'
       or p_request_id is null
       or char_length(clean_recipient_name) not between 1 and 120
       or char_length(clean_phone) not between 8 and 32
       or clean_phone !~ '^[0-9+() -]+$'
       or char_length(clean_address_line1) not between 1 and 250
       or (clean_address_line2 is not null
           and char_length(clean_address_line2) > 250)
       or char_length(clean_subdistrict) not between 1 and 120
       or char_length(clean_district) not between 1 and 120
       or char_length(clean_province) not between 1 and 120
       or clean_postal_code !~ '^[0-9]{5}$'
       or (clean_notes is not null and char_length(clean_notes) > 500) then
        raise exception using
            errcode = '22023',
            message = 'invalid LINE checkout input';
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

    perform pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(p_request_id::text, 0)
    );

    select
        request.line_account_id,
        order_row.id,
        order_row.order_number,
        order_row.grand_total_thb,
        order_row.placed_at
    into saved_request
    from public.line_order_requests as request
    join public.orders as order_row on order_row.id = request.order_id
    where request.request_id = p_request_id;

    if found then
        if saved_request.line_account_id <> account_id then
            raise exception using
                errcode = '23514',
                message = 'checkout request belongs to another LINE account';
        end if;

        return query select
            'CREATED'::text,
            saved_request.id::uuid,
            saved_request.order_number::text,
            saved_request.grand_total_thb::numeric,
            saved_request.placed_at::timestamptz;
        return;
    end if;

    select cart.id
    into active_cart_id
    from public.line_carts as cart
    where cart.line_account_id = account_id
      and cart.status = 'active';

    if not found then
        return query select
            'EMPTY_CART'::text,
            null::uuid,
            null::text,
            null::numeric,
            null::timestamptz;
        return;
    end if;

    perform product.id
    from public.line_cart_items as item
    join public.products as product on product.id = item.product_id
    where item.cart_id = active_cart_id
    order by product.id
    for update of product;

    select cart.id
    into active_cart_id
    from public.line_carts as cart
    where cart.id = active_cart_id
      and cart.line_account_id = account_id
      and cart.status = 'active'
    for update;

    if not found
       or not exists (
            select 1
            from public.line_cart_items
            where cart_id = active_cart_id
       ) then
        return query select
            'EMPTY_CART'::text,
            null::uuid,
            null::text,
            null::numeric,
            null::timestamptz;
        return;
    end if;

    if exists (
        select 1
        from public.line_cart_items as item
        join public.products as product on product.id = item.product_id
        where item.cart_id = active_cart_id
          and not product.is_active
    ) then
        return query select
            'PRODUCT_UNAVAILABLE'::text,
            null::uuid,
            null::text,
            null::numeric,
            null::timestamptz;
        return;
    end if;

    if exists (
        select 1
        from public.line_cart_items as item
        join public.products as product on product.id = item.product_id
        where item.cart_id = active_cart_id
          and item.quantity_cartons > product.stock_cartons
    ) then
        return query select
            'INSUFFICIENT_STOCK'::text,
            null::uuid,
            null::text,
            null::numeric,
            null::timestamptz;
        return;
    end if;

    insert into public.orders (
        line_account_id,
        source_line_cart_id,
        status,
        payment_status,
        payment_method,
        customer_name,
        customer_email,
        customer_phone,
        notes
    )
    values (
        account_id,
        active_cart_id,
        'pending',
        'unpaid',
        'cod',
        clean_recipient_name,
        null,
        clean_phone,
        clean_notes
    )
    returning public.orders.id, public.orders.order_number
    into created_order_id, created_order_number;

    insert into public.order_addresses (
        order_id,
        address_kind,
        source_address_id,
        recipient_name,
        phone,
        address_line1,
        address_line2,
        subdistrict,
        district,
        province,
        postal_code,
        country_code
    )
    values (
        created_order_id,
        'shipping',
        null,
        clean_recipient_name,
        clean_phone,
        clean_address_line1,
        clean_address_line2,
        clean_subdistrict,
        clean_district,
        clean_province,
        clean_postal_code,
        'TH'
    );

    insert into public.order_items (
        order_id,
        product_id,
        sku_snapshot,
        product_name_snapshot,
        quantity_cartons,
        unit_price_thb
    )
    select
        created_order_id,
        product.id,
        product.sku,
        product.name,
        item.quantity_cartons,
        product.price_per_carton
    from public.line_cart_items as item
    join public.products as product on product.id = item.product_id
    where item.cart_id = active_cart_id
    order by product.id;

    update public.orders
    set status = 'confirmed'
    where id = created_order_id
    returning grand_total_thb, placed_at
    into created_order_total, created_order_placed_at;

    update public.line_carts
    set status = 'converted',
        updated_at = now()
    where id = active_cart_id;

    insert into public.line_order_requests (
        request_id,
        line_account_id,
        order_id
    )
    values (
        p_request_id,
        account_id,
        created_order_id
    );

    return query select
        'CREATED'::text,
        created_order_id,
        created_order_number,
        created_order_total,
        created_order_placed_at;
end
$$;

revoke all on function public.create_line_order_from_cart(
    text, uuid, text, text, text, text, text, text, text, text, text
) from public, anon, authenticated;
grant execute on function public.create_line_order_from_cart(
    text, uuid, text, text, text, text, text, text, text, text, text
) to service_role;

commit;
