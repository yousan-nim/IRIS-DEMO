begin;

create table public.line_carts (
    id uuid primary key default gen_random_uuid(),
    line_account_id uuid not null
        references public.line_accounts (id) on delete cascade,
    status text not null default 'active'
        check (status in ('active', 'converted', 'abandoned')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create unique index line_carts_one_active_per_account_uidx
    on public.line_carts (line_account_id)
    where status = 'active';
create index line_carts_account_updated_idx
    on public.line_carts (line_account_id, updated_at desc);

create table public.line_cart_items (
    cart_id uuid not null
        references public.line_carts (id) on delete cascade,
    product_id bigint not null
        references public.products (id) on delete restrict,
    quantity_cartons integer not null
        check (quantity_cartons between 1 and 999),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (cart_id, product_id)
);

create index line_cart_items_product_idx
    on public.line_cart_items (product_id);

alter table public.line_carts enable row level security;
alter table public.line_cart_items enable row level security;

revoke all on public.line_carts, public.line_cart_items
    from public, anon, authenticated;
grant all on public.line_carts, public.line_cart_items
    to service_role;

create function public.add_line_cart_item(
    p_line_user_id text,
    p_sku text,
    p_quantity_cartons integer default 1
)
returns table (
    outcome text,
    cart_id uuid,
    sku text,
    product_name text,
    item_quantity_cartons integer,
    cart_quantity_cartons bigint,
    cart_total_thb numeric
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    account_id uuid;
    active_cart_id uuid;
    normalized_sku text;
    product_row record;
    existing_quantity integer := 0;
    new_quantity integer;
    total_quantity bigint;
    total_thb numeric;
begin
    if p_line_user_id is null
       or p_line_user_id !~ '^U[0-9a-f]{32}$' then
        raise exception using
            errcode = '22023',
            message = 'invalid LINE user ID';
    end if;

    normalized_sku := upper(btrim(coalesce(p_sku, '')));
    if char_length(normalized_sku) > 64
       or normalized_sku !~ '^IRIS-[A-Z0-9]+(-[A-Z0-9]+)*$' then
        raise exception using
            errcode = '22023',
            message = 'invalid product SKU';
    end if;

    if p_quantity_cartons is null
       or p_quantity_cartons not between 1 and 99 then
        raise exception using
            errcode = '22023',
            message = 'quantity must be between 1 and 99 cartons';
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

    select
        product.id,
        product.sku,
        product.name,
        product.price_per_carton,
        product.stock_cartons
    into product_row
    from public.products as product
    where lower(product.sku) = lower(normalized_sku)
      and product.is_active
    for update;

    if not found then
        return query select
            'PRODUCT_UNAVAILABLE'::text,
            null::uuid,
            normalized_sku,
            null::text,
            null::integer,
            null::bigint,
            null::numeric;
        return;
    end if;

    if p_quantity_cartons > product_row.stock_cartons then
        return query select
            'INSUFFICIENT_STOCK'::text,
            null::uuid,
            product_row.sku::text,
            product_row.name::text,
            null::integer,
            null::bigint,
            null::numeric;
        return;
    end if;

    insert into public.line_carts as cart (line_account_id)
    values (account_id)
    on conflict (line_account_id) where status = 'active' do update
    set line_account_id = excluded.line_account_id
    returning cart.id into active_cart_id;

    select item.quantity_cartons
    into existing_quantity
    from public.line_cart_items as item
    where item.cart_id = active_cart_id
      and item.product_id = product_row.id
    for update;

    if not found then
        existing_quantity := 0;
    end if;

    new_quantity := existing_quantity + p_quantity_cartons;
    if new_quantity > product_row.stock_cartons or new_quantity > 999 then
        return query select
            'INSUFFICIENT_STOCK'::text,
            active_cart_id,
            product_row.sku::text,
            product_row.name::text,
            existing_quantity,
            null::bigint,
            null::numeric;
        return;
    end if;

    insert into public.line_cart_items as item (
        cart_id,
        product_id,
        quantity_cartons
    )
    values (
        active_cart_id,
        product_row.id,
        new_quantity
    )
    on conflict on constraint line_cart_items_pkey do update
    set quantity_cartons = excluded.quantity_cartons,
        updated_at = now();

    update public.line_carts
    set updated_at = now()
    where id = active_cart_id;

    select
        coalesce(sum(item.quantity_cartons), 0)::bigint,
        coalesce(sum(item.quantity_cartons * product.price_per_carton), 0)::numeric
    into total_quantity, total_thb
    from public.line_cart_items as item
    join public.products as product on product.id = item.product_id
    where item.cart_id = active_cart_id;

    return query select
        'ADDED'::text,
        active_cart_id,
        product_row.sku::text,
        product_row.name::text,
        new_quantity,
        total_quantity,
        total_thb;
end
$$;

revoke all on function public.add_line_cart_item(text, text, integer)
    from public, anon, authenticated;
grant execute on function public.add_line_cart_item(text, text, integer)
    to service_role;

commit;
